import { useState, useEffect, useCallback } from 'react';
import api from '@/lib/api';
import { isEffectiveHRCoordinator, isEffectiveHRTeamLeader } from '@/lib/hrIdentity';
import type { Task, User } from '@/types';
import {
  EMPTY_TASK_NOTIFICATIONS,
  type TaskNotificationData,
  computePersonalTaskNotifications,
  isPersonalNotificationEligibleUser,
} from '@/lib/missionClassification';

const STORAGE_KEY_PREFIX = 'lastTaskCheck';
const LEGACY_STORAGE_KEY = 'lastTaskCheck';
const UPDATE_EVENT = 'enactus:task-notifications-updated';
const SHARED_CHECK_TTL_MS = 5000;

function storageKeyForUser(userId: string): string {
  return `${STORAGE_KEY_PREFIX}:${userId}`;
}

// Hidden mobile/desktop Sidebars and Overview/Tasks pages can mount this hook sequentially
// milliseconds apart. Share both the in-flight promise AND the recent per-account snapshot
// so late mounts receive the exact `newTasksCount` without clobbering `lastTaskCheck`.
let activeCheck: { userId: string; promise: Promise<TaskNotificationData> } | null = null;
let lastResult: { userId: string; data: TaskNotificationData; fetchedAt: number } | null = null;

export function clearTaskNotificationStorage(): void {
  activeCheck = null;
  lastResult = null;
  if (typeof window === 'undefined') return;
  sessionStorage.removeItem(LEGACY_STORAGE_KEY);
  sessionStorage.removeItem('taskNotificationShown');
  const keysToRemove: string[] = [];
  for (let i = 0; i < sessionStorage.length; i += 1) {
    const key = sessionStorage.key(i);
    if (key && (key.startsWith(`${STORAGE_KEY_PREFIX}:`) || key.startsWith('taskNotificationShown:'))) {
      keysToRemove.push(key);
    }
  }
  for (const key of keysToRemove) {
    sessionStorage.removeItem(key);
  }
}

async function fetchPersonalTaskNotifications(
  userId: string,
  forceFresh: boolean
): Promise<TaskNotificationData> {
  if (!forceFresh) {
    if (activeCheck?.userId === userId) {
      return activeCheck.promise;
    }
    if (lastResult?.userId === userId && Date.now() - lastResult.fetchedAt < SHARED_CHECK_TTL_MS) {
      return lastResult.data;
    }
  }

  const promise = (async (): Promise<TaskNotificationData> => {
    const key = storageKeyForUser(userId);
    const lastCheckStr = sessionStorage.getItem(key);
    const parsedLastCheck = lastCheckStr ? parseInt(lastCheckStr, 10) : 0;
    const lastCheck = Number.isNaN(parsedLastCheck) ? 0 : parsedLastCheck;

    const { data: tasks } = await api.get<Task[]>('/tasks');

    // Verify account did not switch while the request was in flight.
    const latestUserRaw = sessionStorage.getItem('user');
    if (!latestUserRaw) return EMPTY_TASK_NOTIFICATIONS;
    let latestUser: Partial<User> | null = null;
    try {
      latestUser = JSON.parse(latestUserRaw) as Partial<User>;
    } catch {
      return EMPTY_TASK_NOTIFICATIONS;
    }
    if (!latestUser?.id || !latestUser.role || latestUser.id !== userId || !isPersonalNotificationEligibleUser(latestUser)) {
      return EMPTY_TASK_NOTIFICATIONS;
    }

    const identity = {
      role: latestUser.role,
      department: latestUser.department,
      email: latestUser.email,
      title: latestUser.title,
      position: latestUser.position,
      responsibleDepartments: latestUser.responsibleDepartments,
    };
    const requireHRDepartment =
      isEffectiveHRTeamLeader(identity) || isEffectiveHRCoordinator(identity);
    const notificationState = computePersonalTaskNotifications(
      Array.isArray(tasks) ? tasks : [],
      userId,
      lastCheck,
      { requireHRDepartment }
    );

    lastResult = { userId, data: notificationState, fetchedAt: Date.now() };
    sessionStorage.setItem(key, Date.now().toString());
    window.dispatchEvent(
      new CustomEvent(UPDATE_EVENT, {
        detail: { userId, data: notificationState },
      })
    );
    return notificationState;
  })();

  const entry = { userId, promise };
  activeCheck = entry;
  const release = () => {
    if (activeCheck === entry) activeCheck = null;
  };
  void promise.then(release, release);

  return promise;
}

async function loadTaskNotifications(forceFresh = false): Promise<TaskNotificationData | undefined> {
  if (typeof window === 'undefined') return undefined;

  try {
    const userRaw = sessionStorage.getItem('user');
    if (!userRaw) {
      return EMPTY_TASK_NOTIFICATIONS;
    }

    const userData = JSON.parse(userRaw) as { id?: string; role?: string };
    if (!isPersonalNotificationEligibleUser(userData) || !userData.id) {
      return EMPTY_TASK_NOTIFICATIONS;
    }

    return await fetchPersonalTaskNotifications(userData.id, forceFresh);
  } catch {
    // Request errors may include bearer headers; keep them out of the console.
    console.error('❌ Failed to check for new tasks');
    return undefined;
  }
}

export function useTaskNotifications() {
  const [notificationData, setNotificationData] = useState<TaskNotificationData>(EMPTY_TASK_NOTIFICATIONS);

  const checkForNewTasks = useCallback(async () => {
    const next = await loadTaskNotifications(true);
    if (next) setNotificationData(next);
  }, []);

  useEffect(() => {
    let active = true;

    const load = () =>
      loadTaskNotifications(false).then((next) => {
        if (active && next) setNotificationData(next);
      });

    const handleSync = (event: Event) => {
      if (!active) return;
      const custom = event as CustomEvent<{ userId?: string; data?: TaskNotificationData }>;
      const currentRaw = sessionStorage.getItem('user');
      if (!currentRaw) {
        setNotificationData(EMPTY_TASK_NOTIFICATIONS);
        return;
      }
      try {
        const current = JSON.parse(currentRaw) as { id?: string };
        if (current?.id && custom.detail?.userId === current.id && custom.detail?.data) {
          setNotificationData(custom.detail.data);
        }
      } catch {
        // Ignore malformed storage
      }
    };

    window.addEventListener(UPDATE_EVENT, handleSync);
    void load();
    const interval = setInterval(() => {
      void load();
    }, 30000);

    return () => {
      active = false;
      clearInterval(interval);
      window.removeEventListener(UPDATE_EVENT, handleSync);
    };
  }, []);

  return { ...notificationData, refresh: checkForNewTasks };
}
