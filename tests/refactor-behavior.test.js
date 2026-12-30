import {after, before, describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {startServer} from './server-helper.js';

describe('Booking API refactor behavior preservation', () => {
  let server;

  const post = (path, data) =>
    server.api(path, {method: 'POST', body: JSON.stringify(data)});
  const patch = (path, data) =>
    server.api(path, {method: 'PATCH', body: JSON.stringify(data)});

  before(async () => {
    server = await startServer();
  });

  after(async () => {
    await server.stop();
  });

  it('orders GET /api/bookings?owner=... by date ASC, start_time ASC, id ASC', async () => {
    const afternoon = await post('/api/bookings', {
      roomId: 1,
      owner: 'An',
      title: 'Họp chiều',
      date: '2027-06-01',
      startTime: '14:00',
      endTime: '15:00',
    });
    assert.equal(afternoon.status, 201);

    const morning = await post('/api/bookings', {
      roomId: 1,
      owner: 'An',
      title: 'Họp sáng',
      date: '2027-06-01',
      startTime: '09:00',
      endTime: '10:00',
    });
    assert.equal(morning.status, 201);

    const res = await server.api('/api/bookings?owner=An');
    assert.equal(res.status, 200);
    assert.deepEqual(
      res.body.map((b) => ({title: b.title, startTime: b.startTime})),
      [
        {title: 'Họp sáng', startTime: '09:00'},
        {title: 'Họp chiều', startTime: '14:00'},
      ],
    );
  });

  it('preserves owner and title whitespace verbatim on single POST /api/bookings', async () => {
    const created = await post('/api/bookings', {
      roomId: 1,
      owner: '  Binh  ',
      title: '  Hop nhom  ',
      date: '2027-06-02',
      startTime: '09:00',
      endTime: '10:00',
    });
    assert.equal(created.status, 201);

    const all = await server.api('/api/bookings');
    const saved = all.body.find((b) => b.date === '2027-06-02');
    assert.equal(saved.owner, '  Binh  ');
    assert.equal(saved.title, '  Hop nhom  ');

    const trimmedQuery = await server.api('/api/bookings?owner=Binh');
    assert.equal(trimmedQuery.body.length, 0);
  });

  it('still supports POST /api/bookings/:id/cancel in addition to PATCH', async () => {
    await post('/api/bookings', {
      roomId: 1,
      owner: 'Chi',
      title: 'Cancel via POST',
      date: '2027-06-03',
      startTime: '09:00',
      endTime: '10:00',
    });
    const list = await server.api('/api/bookings?owner=Chi');
    const bookingId = list.body[0].id;

    const cancelled = await post(`/api/bookings/${bookingId}/cancel`, {});
    assert.equal(cancelled.status, 200);
    assert.deepEqual(cancelled.body, {
      ok: true,
      id: bookingId,
      status: 'cancelled',
      cancelledIds: [bookingId],
    });
  });

  it('keeps cancel idempotent (200 with empty cancelledIds) when cancelling an already-cancelled future booking', async () => {
    await post('/api/bookings', {
      roomId: 1,
      owner: 'Dung',
      title: 'Cancel twice',
      date: '2027-06-04',
      startTime: '09:00',
      endTime: '10:00',
    });
    const list = await server.api('/api/bookings?owner=Dung');
    const bookingId = list.body[0].id;

    const first = await patch(`/api/bookings/${bookingId}/cancel`, {});
    assert.equal(first.status, 200);

    const second = await patch(`/api/bookings/${bookingId}/cancel`, {});
    assert.equal(second.status, 200);
    assert.deepEqual(second.body, {
      ok: true,
      id: bookingId,
      status: 'cancelled',
      cancelledIds: [],
    });
  });

  it('allows scope=following cancel from an already-cancelled anchor in a weekly series', async () => {
    await post('/api/bookings', {
      roomId: 2,
      owner: 'Em',
      title: 'Weekly series',
      date: '2027-06-05',
      startTime: '10:00',
      endTime: '11:00',
      repeatWeekly: true,
      weeks: 3,
    });
    const series = (await server.api('/api/bookings?owner=Em')).body;
    assert.equal(series.length, 3);

    const firstCancel = await patch(`/api/bookings/${series[0].id}/cancel`, {scope: 'single'});
    assert.equal(firstCancel.status, 200);

    const followCancel = await patch(`/api/bookings/${series[0].id}/cancel`, {scope: 'following'});
    assert.equal(followCancel.status, 200);
    assert.deepEqual(followCancel.body.cancelledIds, [series[1].id, series[2].id]);
  });
});
