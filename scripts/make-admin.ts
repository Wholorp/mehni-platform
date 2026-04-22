/**
 * Usage: npx tsx scripts/make-admin.ts <email>
 *
 * Sets a user's role to ADMIN in the database.
 */

import { PrismaClient } from "@prisma/client"
import { PrismaPg } from "@prisma/adapter-pg"

const email = process.argv[2]

if (!email) {
  console.error("Usage: npx tsx scripts/make-admin.ts <email>")
  process.exit(1)
}

async function main() {
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! })
  const prisma = new PrismaClient({ adapter })

  const user = await prisma.user.findUnique({ where: { email } })

  if (!user) {
    console.error(`المستخدم غير موجود: ${email}`)
    process.exit(1)
  }

  await prisma.user.update({
    where: { email },
    data: { role: "ADMIN" },
  })

  console.log(`تم تعيين ${email} كأدمن`)
  await prisma.$disconnect()
}

main()
