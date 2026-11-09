require('../../../tools/dev/load-env').loadEnv();
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function main() {
    const brands = await prisma.brands.findMany({ select: { id: true, name: true } });
    const admin = await prisma.contacts.findUnique({
        where: { email: 'info@dhutchinson.co.uk' },
        include: { user_account: true, crew: true },
    });
    const equipment = await prisma.equipment.count();
    const members = admin?.crew
        ? await prisma.brandMember.findMany({
            where: { crew_id: admin.crew.id },
            include: { brand: { select: { name: true } } },
        })
        : [];

    console.log(JSON.stringify({
        brands,
        admin: {
            id: admin?.id,
            email: admin?.email,
            hasPassword: Boolean(admin?.user_account?.password_hash),
            crewId: admin?.crew?.id,
            brands: members.map((member) => member.brand.name),
        },
        equipment,
    }, null, 2));
}

main()
    .catch((error) => {
        console.error(error);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
