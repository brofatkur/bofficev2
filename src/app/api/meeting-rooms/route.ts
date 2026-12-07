import { NextRequest, NextResponse } from 'next/server';
import { addMeetingRoom, getBranches, getMeetingRooms, readableError } from '@/lib/data-store';
import { getCurrentStaffRole } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  const [rooms, branches] = await Promise.all([getMeetingRooms(), getBranches()]);
  const activeBranchIds = new Set(branches.filter((branch) => branch.status === 'active').map((branch) => branch.id));
  return NextResponse.json({
    success: true,
    data: rooms.filter((room) => activeBranchIds.has(room.branchId)).map(({ id, branchId, name, capacity }) => ({ id, branchId, name, capacity })),
  });
}

export async function POST(req: NextRequest) {
  try {
    const staff = await getCurrentStaffRole();
    if (!staff || !['super_admin', 'branch_admin'].includes(staff.role)) {
      return NextResponse.json({ success: false, error: 'Hanya super admin atau admin cabang yang dapat menambah venue.' }, { status: 403 });
    }

    const body = await req.json();
    const branchId = String(body.branchId || '').trim();
    const name = String(body.name || '').trim();
    const capacity = Number(body.capacity);
    const hourlyOverageRate = Number(body.hourlyOverageRate);
    const facilities = Array.isArray(body.facilities)
      ? body.facilities
      : String(body.facilities || '').split(',');

    if (!branchId || !name || !Number.isInteger(capacity) || capacity < 1 || capacity > 500) {
      return NextResponse.json({ success: false, error: 'Cabang, nama venue, dan kapasitas 1–500 orang wajib diisi.' }, { status: 400 });
    }
    if (!Number.isFinite(hourlyOverageRate) || hourlyOverageRate < 0) {
      return NextResponse.json({ success: false, error: 'Tarif per jam tidak valid.' }, { status: 400 });
    }
    if (staff.role === 'branch_admin' && staff.branchId !== branchId) {
      return NextResponse.json({ success: false, error: 'Anda hanya dapat menambah venue pada cabang sendiri.' }, { status: 403 });
    }

    const branch = (await getBranches()).find((item) => item.id === branchId && item.status === 'active');
    if (!branch) return NextResponse.json({ success: false, error: 'Cabang tidak ditemukan atau sedang tidak aktif.' }, { status: 404 });

    const venue = await addMeetingRoom({ branchId, name, capacity, facilities, hourlyOverageRate });
    return NextResponse.json({ success: true, data: venue }, { status: 201 });
  } catch (error) {
    const message = readableError(error, 'Venue gagal disimpan.');
    return NextResponse.json({ success: false, error: message }, { status: /sudah ada/i.test(message) ? 409 : 500 });
  }
}
