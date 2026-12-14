import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createApp, registerClient } from './helpers';

describe('Profile details and geo reference data (e2e)', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('lists countries with dial code and currency, without signing in', async () => {
    const res = await request(app.getHttpServer()).get('/geo/countries').expect(200);
    const india = res.body.find((c: { code: string }) => c.code === 'IN');
    expect(india).toMatchObject({ name: 'India', dialCode: '91', currency: 'INR' });
    expect(res.headers['cache-control']).toContain('max-age');
  });

  it('lists the states of India and the cities of Tamil Nadu', async () => {
    const states = (await request(app.getHttpServer()).get('/geo/countries/IN/states').expect(200)).body;
    expect(states).toEqual(expect.arrayContaining([{ code: 'TN', name: 'Tamil Nadu' }]));
    const cities = (await request(app.getHttpServer()).get('/geo/countries/IN/states/TN/cities').expect(200)).body;
    expect(cities).toEqual(expect.arrayContaining(['Chennai', 'Coimbatore', 'Madurai']));
  });

  it('returns 404 for unknown countries and states', async () => {
    await request(app.getHttpServer()).get('/geo/countries/ZZ/states').expect(404);
    await request(app.getHttpServer()).get('/geo/countries/IN/states/XX/cities').expect(404);
  });

  it('saves date of birth, location and phone through onboarding', async () => {
    const c = await registerClient(app);
    await c
      .post('/onboarding', {
        name: 'Kavya',
        currency: 'INR',
        profile: { dateOfBirth: '2000-04-10', country: 'IN', stateCode: 'TN', city: 'Chennai', phone: '+91 98765 43210' },
      })
      .expect(200);
    const profile = (await c.get('/profile').expect(200)).body;
    expect(profile).toMatchObject({ dateOfBirth: '2000-04-10', country: 'IN', stateCode: 'TN', state: 'Tamil Nadu', city: 'Chennai', phone: '+919876543210' });
    expect(profile.ageRange).not.toBeNull();
  });

  it('accepts any ISO currency, not only a fixed few', async () => {
    const c = await registerClient(app);
    const prefs = (await c.patch('/preferences', { currency: 'MYR' }).expect(200)).body;
    expect(prefs.currency).toBe('MYR');
    await c.patch('/preferences', { currency: 'XYZ' }).expect(400);
  });

  it('rejects invalid details with a clear message', async () => {
    const c = await registerClient(app);
    const future = (await c.patch('/profile', { dateOfBirth: '2999-01-01' }).expect(400)).body;
    expect(future.message).toBe('Date of birth cannot be in the future');
    expect((await c.patch('/profile', { phone: '+91 123' }).expect(400)).body.message).toBe('Enter a valid phone number');
    expect((await c.patch('/profile', { country: 'IN', stateCode: 'CA' }).expect(400)).body.message).toBe('Choose a state from the list');
    expect((await c.patch('/profile', { country: 'ZZ' }).expect(400)).body.message).toBe('Choose a country from the list');
  });

  it('clears the state when the country changes', async () => {
    const c = await registerClient(app);
    await c.patch('/profile', { country: 'IN', stateCode: 'TN' }).expect(200);
    const moved = (await c.patch('/profile', { country: 'AE' }).expect(200)).body;
    expect(moved).toMatchObject({ country: 'AE', stateCode: null, state: null });
  });
});
