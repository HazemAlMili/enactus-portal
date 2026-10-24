import request from 'supertest';
import app from '../index';

describe('Malformed request bodies', () => {
  test('malformed JSON is400 with CORS and does not expose the body', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const response = await request(app).post('/api/auth/change-password')
        .set('Origin', 'https://enactus-portal.vercel.app')
        .set('Content-Type', 'application/json').send('{"privateFixture":');
      expect(response.status).toBe(400);
      expect(response.headers['access-control-allow-origin']).toBe('https://enactus-portal.vercel.app');
      expect(response.body).toEqual({ message: 'Invalid JSON request body' });
    } finally { spy.mockRestore(); }
  });
  test('valid JSON retains the normal missing-bearer401 boundary', async () => {
    const response = await request(app).post('/api/auth/change-password').send({});
    expect(response.status).toBe(401);
  });
});
