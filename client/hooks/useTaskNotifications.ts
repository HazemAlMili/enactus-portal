import { useState, useEffect, useCallback } from 'react';
import api from '@/lib/api';
import type { Task } from '@/types';

interface TaskNotificationData {
  newTasksCount: number;
  pendingTasksCount: number;
  hasNewTasks: boolean;
  lastChecked: number;
}

const STORAGE_KEY = 'lastTaskCheck';

async function loadTaskNotifications(): Promise<TaskNotificationData | undefined> {
    // Only run in browser environment
    if (typeof window === 'undefined') return;
    
    try {
      const user = sessionStorage.getItem('user');
      if (!user) {
        console.log('⚠️ No user found in sessionStorage for task notifications');
        return;
      }
      
      const userData = JSON.parse(user);
      console.log('🔔 Checking tasks for user:', userData.name, 'Role:', userData.role);
      
      // Only check for Members (Heads don't need task notifications)
      if (userData.role !== 'Member') {
        console.log('⚠️ User is not a Member, skipping task notifications');
        return;
      }

      // Get last check timestamp from sessionStorage
      const lastCheckStr = sessionStorage.getItem(STORAGE_KEY);
      const lastCheck = lastCheckStr ? parseInt(lastCheckStr) : 0;
      console.log('📅 Last task check was at:', lastCheck ? new Date(lastCheck).toLocaleString() : 'Never');

      // Fetch tasks
      console.log('📥 Fetching tasks from API...');
      const { data: tasks } = await api.get<Task[]>('/tasks');
      console.log('✅ Fetched tasks:', tasks.length, 'total');
      
      // Filter for pending/rejected tasks (active tasks for member)
      const activeTasks = tasks.filter((t) =>
        ['Pending', 'Rejected'].includes(t.status)
      );
      console.log('📊 Active tasks (Pending/Rejected):', activeTasks.length);
      
      // Count new tasks (created after last check)
      const newTasks = tasks.filter((t) => {
        const createdAt = new Date(t.createdAt).getTime();
        return createdAt > lastCheck && t.status === 'Pending';
      });
      console.log('🆕 New tasks since last check:', newTasks.length);

      const notificationState = {
        newTasksCount: newTasks.length,
        pendingTasksCount: activeTasks.length,
        hasNewTasks: newTasks.length > 0,
        lastChecked: lastCheck,
      };
      
      console.log('🔔 Setting notification data:', notificationState);

      // Update last checked timestamp
      sessionStorage.setItem(STORAGE_KEY, Date.now().toString());
      return notificationState;
      
    } catch (error) {
      console.error('❌ Failed to check for new tasks:', error);
    }
}

export function useTaskNotifications() {
  const [notificationData, setNotificationData] = useState<TaskNotificationData>({
    newTasksCount: 0, pendingTasksCount: 0, hasNewTasks: false, lastChecked: 0,
  });
  const checkForNewTasks = useCallback(async () => {
    const next = await loadTaskNotifications();
    if (next) setNotificationData(next);
  }, []);

  useEffect(() => {
    let active = true;
    const load = () => loadTaskNotifications().then(next => {
      if (active && next) setNotificationData(next);
    });
    void load();
    const interval = setInterval(load, 30000);
    return () => { active = false; clearInterval(interval); };
  }, []);

  return { ...notificationData, refresh: checkForNewTasks };
}
