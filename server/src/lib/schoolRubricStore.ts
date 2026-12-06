// Reading a school's active rubric from the database. Kept apart from
// schoolRubric.ts so that file stays pure (and testable without a database).

import { prisma } from './prisma.ts'
import { normalizeRubricSpec, type ObservationRubric } from './schoolRubric.ts'

/// The rubric observations at this school use now, as each one keeps it; null
/// when the school uses Danielson.
export async function activeRubricFor(organizationId: string): Promise<ObservationRubric | null> {
  const row = await prisma.schoolRubric.findFirst({
    where: { organizationId, status: 'active' },
    orderBy: { activatedAt: 'desc' },
    select: { id: true, name: true, spec: true },
  })
  if (!row) return null
  const { spec } = normalizeRubricSpec(row.spec)
  return spec ? { id: row.id, name: row.name, ...spec } : null
}
