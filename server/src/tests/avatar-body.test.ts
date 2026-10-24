jest.mock('../lib/supabaseAdmin', () => ({ __esModule: true, default: jest.fn() }));
import express from 'express';
import request from 'supertest';
import getSupabaseAdmin from '../lib/supabaseAdmin';
import { updateAvatar } from '../controllers/userController';
import { mockSupabase, profile } from './helpers/mockSupabase';

describe('Avatar request body validation', () => {
  beforeEach(() => jest.clearAllMocks());

  function app() {
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => { (req as any).user = profile(); next(); });
    app.route('/avatar').put(updateAvatar).delete(updateAvatar);
    return app;
  }

  test.each(['put', 'delete'] as const)('%s without a JSON body returns400 without writing', async method => {
    const db = mockSupabase({ profiles: [profile()] });
    (getSupabaseAdmin as jest.Mock).mockReturnValue(db);
    const response = await request(app())[method]('/avatar');
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ message: 'Avatar data is required' });
    expect(db.writes).toEqual([]);
  });

  test('explicit null still removes the authenticated profile avatar', async () => {
    const db = mockSupabase({ profiles: [profile('caller', { avatar: 'old-image' })] });
    (getSupabaseAdmin as jest.Mock).mockReturnValue(db);
    const response = await request(app()).put('/avatar').send({ avatar: null, id: 'someone-else' });
    expect(response.status).toBe(200);
    expect(response.body.avatar).toBeNull();
    expect(db.tables.profiles[0].avatar).toBeNull();
  });
});
