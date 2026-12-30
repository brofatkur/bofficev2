import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { baliDate, canRemindContract, formatContractDate } from '@/lib/contract-expiry';
import { getContractById, getCustomerById, updateContract } from '@/lib/data-store';
import { formatPhoneNumber, sendWhatsAppMessage } from '@/lib/kirimdev';
import { getCurrentStaffRole } from '@/lib/server-auth';
import { sendSmtpEmail, smtpConfig } from '@/lib/smtp';

export const runtime = 'nodejs';

const pendingSends = new Set<string>();

function failure(error: string, status: number) {
  return NextResponse.json({ success: false, error }, { status });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const { contractId, channel } = body ?? {};
  if (typeof contractId !== 'string' || !contractId || (channel !== 'email' && channel !== 'whatsapp')) {
    return failure('Pilih kontrak dan kanal pengiriman yang valid.', 400);
  }

  try {
    const staff = await getCurrentStaffRole();
    if (!staff) return failure('Akses staf diperlukan.', 403);

    const contract = await getContractById(contractId);
    if (!contract) return failure('Kontrak tidak ditemukan.', 404);
    if (staff.role === 'branch_admin' && (!staff.branchId || staff.branchId !== contract.branchId)) {
      return failure('Anda hanya dapat mengirim pengingat untuk kontrak cabang sendiri.', 403);
    }
    const today = baliDate();
    if (!canRemindContract(contract, today)) {
      return failure('Pengingat tersedia untuk kontrak yang masih berlaku.', 409);
    }

    const customer = await getCustomerById(contract.customerId);
    if (!customer) return failure('Customer kontrak tidak ditemukan.', 404);
    const expiry = formatContractDate(contract.endDate);
    const message = [
      `Yth. ${customer.picName || customer.companyName},`,
      `Kontrak BOffice nomor ${contract.contractNumber} untuk ${customer.companyName} berakhir pada ${expiry}.`,
      'Silakan hubungi tim BOffice untuk konfirmasi perpanjangan kontrak Anda.',
      'Terima kasih,\nTim BOffice',
    ].join('\n\n');

    const sendKey = JSON.stringify([contract.id, channel, contract.endDate, today]);
    if (pendingSends.has(sendKey)) return failure('Pengingat sedang diproses.', 409);
    pendingSends.add(sendKey);
    try {
      if (channel === 'email') {
        const email = customer.email?.trim();
        if (!email || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)) {
          return failure('Email customer belum diisi atau tidak valid.', 422);
        }
        const config = smtpConfig();
        if (!config) return failure('SMTP pengingat belum dikonfigurasi di server.', 503);
        await sendSmtpEmail(config, email, 'Pengingat perpanjangan kontrak BOffice', message);
        return NextResponse.json({ success: true, message: 'Email diterima server SMTP untuk dikirim.' });
      }

      const phone = customer.phone?.trim();
      if (!phone || !/^\+[1-9]\d{7,14}$/.test(formatPhoneNumber(phone))) {
        return failure('Nomor WhatsApp customer belum diisi atau tidak valid.', 422);
      }
      const name = process.env.KIRIMDEV_CONTRACT_TEMPLATE?.trim();
      const language = process.env.KIRIMDEV_CONTRACT_TEMPLATE_LANGUAGE?.trim() || 'id';
      if (!name || !/^[a-z0-9_]+$/.test(name)) {
        return failure('Template WhatsApp pengingat belum dikonfigurasi di server.', 503);
      }
      const parameters = [customer.companyName, contract.contractNumber, expiry]
        .map((value) => value.trim().replace(/\s+/g, ' '));
      const idempotencyKey = createHash('sha256').update(JSON.stringify([sendKey, phone, name, language, parameters])).digest('hex');
      const result = await sendWhatsAppMessage({
        to: phone,
        message,
        messageType: 'contract_renewal',
        template: { name, language, parameters },
        idempotencyKey,
      });
      if (result.log.status === 'simulated') return failure('Akun KirimDev belum dikonfigurasi di Pengaturan.', 503);
      if (!result.success) return failure('KirimDev gagal menerima pesan. Periksa pengaturan akun dan template WhatsApp.', 502);
      await updateContract(contract.id, { lastWaReminderSentAt: new Date().toISOString() })
        .catch(() => console.error('Gagal menyimpan waktu pengingat kontrak WhatsApp.'));
      return NextResponse.json({ success: true, message: 'Pesan WhatsApp diterima KirimDev untuk dikirim.' });
    } finally {
      pendingSends.delete(sendKey);
    }
  } catch {
    return failure('Pengiriman pengingat gagal. Periksa konfigurasi server atau coba lagi nanti.', 502);
  }
}
