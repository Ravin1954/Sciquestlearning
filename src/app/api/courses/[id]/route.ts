import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const course = await prisma.course.findUnique({
    where: { id },
    include: { instructor: { select: { firstName: true, lastName: true, qualifications: true } } },
  })

  if (!course) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  // Strip sensitive URLs from public response — Meet links and content URLs
  // are only accessible to enrolled students via the enrollment record
  const { zoomJoinUrl, zoomStartUrl, contentUrl, classroomUrl, ...publicCourse } = course
  void zoomJoinUrl; void zoomStartUrl; void contentUrl; void classroomUrl
  return NextResponse.json(publicCourse)
}
