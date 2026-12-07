import { Webhook } from 'svix'
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { sendNewUserNotificationEmail } from '@/lib/resend'

export async function POST(req: Request) {
  const WEBHOOK_SECRET = process.env.CLERK_WEBHOOK_SECRET
  if (!WEBHOOK_SECRET) {
    console.error('[clerk-webhook] CLERK_WEBHOOK_SECRET is not set')
    return NextResponse.json({ error: 'Server misconfigured' }, { status: 500 })
  }

  const body = await req.text()
  const svix_id = req.headers.get('svix-id')
  const svix_timestamp = req.headers.get('svix-timestamp')
  const svix_signature = req.headers.get('svix-signature')

  if (!svix_id || !svix_timestamp || !svix_signature) {
    return NextResponse.json({ error: 'Missing svix headers' }, { status: 400 })
  }

  const wh = new Webhook(WEBHOOK_SECRET)
  let evt: { type: string; data: Record<string, unknown> }
  try {
    evt = wh.verify(body, {
      'svix-id': svix_id,
      'svix-timestamp': svix_timestamp,
      'svix-signature': svix_signature,
    }) as { type: string; data: Record<string, unknown> }
  } catch {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 })
  }

  const { type, data } = evt

  if (type === 'user.created' || type === 'user.updated') {
    const { id, first_name, last_name, email_addresses, public_metadata } = data as {
      id: string
      first_name: string
      last_name: string
      email_addresses: { email_address: string }[]
      public_metadata: { role?: string }
    }
    const email = email_addresses?.[0]?.email_address
    if (!email) return NextResponse.json({ ok: true })

    const role = (public_metadata?.role as string) || 'STUDENT'

    await prisma.user.upsert({
      where: { clerkId: id },
      update: {
        firstName: first_name || '',
        lastName: last_name || '',
        email,
        role: role.toUpperCase() as 'ADMIN' | 'INSTRUCTOR' | 'STUDENT',
      },
      create: {
        clerkId: id,
        role: role.toUpperCase() as 'ADMIN' | 'INSTRUCTOR' | 'STUDENT',
        firstName: first_name || '',
        lastName: last_name || '',
        email,
      },
    })

    if (type === 'user.created') {
      const name = [first_name, last_name].filter(Boolean).join(' ')
      sendNewUserNotificationEmail(name, email, role).catch(
        (err) => console.error('[email] new user notification failed:', err)
      )
    }
  }

  return NextResponse.json({ ok: true })
}
