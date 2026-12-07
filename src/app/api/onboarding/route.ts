import { auth, clerkClient } from '@clerk/nextjs/server'
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

// Students can enroll from any country worldwide

const ALLOWED_INSTRUCTOR_COUNTRIES = new Set([
  'United States', 'Canada', 'Mexico',
])

export async function POST(req: Request) {
  try {
  const { userId } = await auth()
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json()
  const { role, firstName: bodyFirstName, lastName: bodyLastName, timezone, country, qualifications, aboutMe, certificatesUrl, subjects, age, gender, gradeLevel, fathersName, mothersName } = body

  if (!role || !timezone) {
    return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
  }

  if (!country) {
    return NextResponse.json({ error: 'Please select your country.' }, { status: 400 })
  }

  if (role === 'instructor' && !ALLOWED_INSTRUCTOR_COUNTRIES.has(country)) {
    return NextResponse.json({
      error: 'Instructor registration is currently available for residents of the United States, Canada, and Mexico only.',
    }, { status: 400 })
  }


  const clerk = await clerkClient()
  const clerkUser = await clerk.users.getUser(userId)

  const firstName = bodyFirstName || clerkUser.firstName || ''
  const lastName = bodyLastName || clerkUser.lastName || ''
  const email = clerkUser.emailAddresses[0]?.emailAddress || ''

  const dbRole = role === 'instructor' ? 'INSTRUCTOR' : 'STUDENT'

  const studentFields =
    dbRole === 'STUDENT'
      ? {
          age: age ? parseInt(age) : null,
          gender: gender || null,
          gradeLevel: gradeLevel || null,
          fathersName: fathersName || null,
          mothersName: mothersName || null,
        }
      : {}

  const existingUser = await prisma.user.findFirst({
    where: { OR: [{ clerkId: userId }, { email }] },
  })

  const instructorFields = dbRole === 'INSTRUCTOR' ? { instructorStatus: 'PENDING_REVIEW' as const } : {}

  if (existingUser) {
    await prisma.user.update({
      where: { id: existingUser.id },
      data: {
        clerkId: userId,
        firstName,
        lastName,
        role: dbRole,
        timezone,
        country,
        qualifications: qualifications || null,
        aboutMe: aboutMe || null,
        certificatesUrl: certificatesUrl || null,
        subjects: subjects || [],
        ...studentFields,
        ...instructorFields,
      },
    })
  } else {
    await prisma.user.create({
      data: {
        clerkId: userId,
        role: dbRole,
        firstName,
        lastName,
        email,
        timezone,
        country,
        qualifications: qualifications || null,
        aboutMe: aboutMe || null,
        certificatesUrl: certificatesUrl || null,
        subjects: subjects || [],
        ...studentFields,
        ...instructorFields,
      },
    })
  }

  const safeRole = role === 'instructor' ? 'instructor' : 'student'
  await clerk.users.updateUserMetadata(userId, {
    publicMetadata: { role: safeRole },
  })

  return NextResponse.json({ success: true })
  } catch (err: unknown) {
    console.error('[onboarding] unexpected error:', err)
    const message = err instanceof Error ? err.message : 'Internal server error'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
