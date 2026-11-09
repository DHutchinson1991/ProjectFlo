// Moonrise Films Platform Setup - Brand, Settings, and Team
// Creates: Brand entity, settings, payment schedule templates, team members, roles
import { PrismaClient, $Enums, EquipmentCategory } from "@prisma/client";
import { createSeedLogger, SeedType } from '../utils/seed-logger';
import * as bcrypt from "bcrypt";

let prisma: PrismaClient;
const logger = createSeedLogger(SeedType.MOONRISE);

export async function createMoonriseBrand(db: PrismaClient) {
    prisma = db;
    logger.sectionHeader('Brand Setup', 'Moonrise Films');

    const moonriseBrand = await prisma.brands.upsert({
        where: { name: "Moonrise Films" },
        update: {
            display_name: "Moonrise Films",
            description: "Premium wedding videography specializing in personal and intimate events",
            business_type: "Wedding Videography",
            website: "https://moonrisefilms.com",
            email: "hello@moonrisefilms.com",
            phone: "+44 1952 555010",
            address_line1: "2 Brambles Walk",
            address_line2: "Wellington",
            city: "Telford",
            state: "Shropshire",
            country: "United Kingdom",
            postal_code: "TF1 2ED",
            timezone: "Europe/London",
            currency: "GBP",
            default_payment_method: "Bank Transfer",
            payment_terms_days: 30,
            bank_name: "Starling Bank",
            bank_account_name: "Moonrise Films",
            bank_sort_code: "60-83-71",
            bank_account_number: "82345678",
            is_active: true,
        },
        create: {
            name: "Moonrise Films",
            display_name: "Moonrise Films",
            description: "Premium wedding videography specializing in personal and intimate events",
            business_type: "Wedding Videography",
            website: "https://moonrisefilms.com",
            email: "hello@moonrisefilms.com",
            phone: "+44 1952 555010",
            address_line1: "2 Brambles Walk",
            address_line2: "Wellington",
            city: "Telford",
            state: "Shropshire",
            country: "United Kingdom",
            postal_code: "TF1 2ED",
            timezone: "Europe/London",
            currency: "GBP",
            default_payment_method: "Bank Transfer",
            payment_terms_days: 30,
            bank_name: "Starling Bank",
            bank_account_name: "Moonrise Films",
            bank_sort_code: "60-83-71",
            bank_account_number: "82345678",
            is_active: true,
        },
    });

    if (!moonriseBrand.logo_url) {
        await prisma.brands.update({
            where: { id: moonriseBrand.id },
            data: { logo_url: "/brand/moonrise-wordmark.svg" },
        });
    }

    // Create brand settings for Moonrise Films
    const brandSettings = [
        {
            brand_id: moonriseBrand.id,
            key: "default_timezone",
            value: "Europe/London",
            data_type: "string",
            category: "general",
            description: "Default timezone for Moonrise Films",
        },
        {
            brand_id: moonriseBrand.id,
            key: "client_portal_enabled",
            value: "true",
            data_type: "boolean",
            category: "features",
            description: "Enable client portal access",
        },
        {
            brand_id: moonriseBrand.id,
            key: "default_film_length",
            value: "5",
            data_type: "number",
            category: "workflow",
            description: "Default film length in minutes",
        },
        {
            brand_id: moonriseBrand.id,
            key: "branding_colors",
            value: JSON.stringify({
                primary: "#8B5A3C", // Warm brown
                secondary: "#F4A460", // Sandy brown
                accent: "#DAA520" // Goldenrod
            }),
            data_type: "json",
            category: "branding",
            description: "Moonrise Films brand color palette",
        },
        {
            brand_id: moonriseBrand.id,
            key: "overtime_multiplier",
            value: "1.5",
            data_type: "number",
            category: "finance",
            description: "Overtime rate multiplier applied to hourly rate (e.g. 1.5 = time-and-a-half)",
        },
        {
            brand_id: moonriseBrand.id,
            key: "proposal_defaults",
            value: JSON.stringify({
                theme: "cinematic-dark",
                heroTitleTemplate: "{client_name}'s Wedding",
                heroSubtitleTemplate: "{event_date}",
                introMessageTemplate: "Dear {first_name}, thank you for considering Moonrise Films for your {event_type}. We film the day as it happens, from the morning through the last dance.",
                tagline: "Cinematic wedding films, made in Shropshire",
                aboutText: "Moonrise Films is a wedding videography studio in Telford. We film the day as it happens and cut it into a film you can keep.",
                footerText: "Moonrise Films · Telford",
                termsText: "This proposal is valid for 30 days from the date of issue. A 50% non-refundable deposit is required to secure your date, with the remaining balance due 30 days before the event. Cancellations made within 60 days of the event are subject to the full contract amount.",
                socialLinks: {
                    instagram: "https://instagram.com/moonrisefilms",
                    facebook: "",
                    youtube: "",
                    website: "https://moonrisefilms.com",
                },
            }),
            data_type: "json",
            category: "proposals",
            description: "Default copy and terms used when a proposal is created",
        },
        {
            brand_id: moonriseBrand.id,
            key: "discovery_call_duration_minutes",
            value: "20",
            data_type: "number",
            category: "meetings",
            description: "Default discovery call length",
        },
        {
            brand_id: moonriseBrand.id,
            key: "discovery_call_description",
            value: "A short call to talk through the day, the venue, and the film you want.",
            data_type: "string",
            category: "meetings",
            description: "Default discovery call description",
        },
        {
            brand_id: moonriseBrand.id,
            key: "discovery_call_available_days",
            value: JSON.stringify([1, 2, 3, 4, 5]),
            data_type: "json",
            category: "meetings",
            description: "Weekdays Moonrise takes discovery calls",
        },
        {
            brand_id: moonriseBrand.id,
            key: "discovery_call_available_from",
            value: "09:00",
            data_type: "string",
            category: "meetings",
            description: "Discovery call window start",
        },
        {
            brand_id: moonriseBrand.id,
            key: "discovery_call_available_to",
            value: "17:00",
            data_type: "string",
            category: "meetings",
            description: "Discovery call window end",
        },
        {
            brand_id: moonriseBrand.id,
            key: "discovery_call_google_meet_link",
            value: "https://meet.google.com/mrf-moon-rise",
            data_type: "string",
            category: "meetings",
            description: "Meeting link copied onto discovery calls",
        },
    ];

    for (const settingData of brandSettings) {
        await prisma.brand_settings.upsert({
            where: {
                brand_id_key: {
                    brand_id: settingData.brand_id,
                    key: settingData.key,
                },
            },
            update: settingData,
            create: settingData,
        });
    }

    logger.success('Created Moonrise Films brand with settings');

    // ── Default Payment Schedule Templates ──────────────────────────────────
    const defaultTemplates = [
        {
            name: '50/50 Split',
            description: '50% booking deposit, 50% final balance due 30 days before the event',
            is_default: true,
            rules: [
                { label: 'Booking Deposit', amount_type: 'PERCENT', amount_value: 50, trigger_type: 'AFTER_BOOKING', trigger_days: 0, order_index: 0 },
                { label: 'Final Balance (30 days before)', amount_type: 'PERCENT', amount_value: 50, trigger_type: 'BEFORE_EVENT', trigger_days: 30, order_index: 1 },
            ],
        },
        {
            name: '3-Way Split',
            description: '34% on booking, 33% at 60 days before, 33% final balance at 30 days before',
            is_default: false,
            rules: [
                { label: 'Booking Deposit', amount_type: 'PERCENT', amount_value: 34, trigger_type: 'AFTER_BOOKING', trigger_days: 0, order_index: 0 },
                { label: 'Second Instalment (60 days before)', amount_type: 'PERCENT', amount_value: 33, trigger_type: 'BEFORE_EVENT', trigger_days: 60, order_index: 1 },
                { label: 'Final Balance (30 days before)', amount_type: 'PERCENT', amount_value: 33, trigger_type: 'BEFORE_EVENT', trigger_days: 30, order_index: 2 },
            ],
        },
        {
            name: 'Full Upfront',
            description: '100% of the fee due on booking',
            is_default: false,
            rules: [
                { label: 'Full Payment on Booking', amount_type: 'PERCENT', amount_value: 100, trigger_type: 'AFTER_BOOKING', trigger_days: 0, order_index: 0 },
            ],
        },
        {
            name: '25/75 Split',
            description: '25% retainer on booking, 75% final balance due 30 days before',
            is_default: false,
            rules: [
                { label: 'Booking Retainer', amount_type: 'PERCENT', amount_value: 25, trigger_type: 'AFTER_BOOKING', trigger_days: 0, order_index: 0 },
                { label: 'Final Balance (30 days before)', amount_type: 'PERCENT', amount_value: 75, trigger_type: 'BEFORE_EVENT', trigger_days: 30, order_index: 1 },
            ],
        },
    ];

    for (const tpl of defaultTemplates) {
        const existing = await prisma.payment_schedule_templates.findFirst({
            where: { brand_id: moonriseBrand.id, name: tpl.name },
        });
        if (!existing) {
            await prisma.payment_schedule_templates.create({
                data: {
                    brand_id: moonriseBrand.id,
                    name: tpl.name,
                    description: tpl.description,
                    is_default: tpl.is_default,
                    is_active: true,
                    rules: { create: tpl.rules },
                },
            });
            logger.success(`Created payment schedule template: ${tpl.name}`);
        }
    }

    return moonriseBrand;
}

export async function createMoonriseTeam(db: PrismaClient, brandId: number) {
    prisma = db;
    logger.sectionHeader('Team Setup');

    const permissionIds = await ensureStudioPermissions(prisma);
    await ensureBrandRole(prisma, brandId, "Owner", "Full access to the brand, its settings, and its people.", [
        "manage_brand", "manage_users", "manage_settings", "manage_work", "view_studio",
    ], permissionIds);
    const adminRole = await ensureBrandRole(prisma, brandId, "Admin", "Manages people, studio settings, and the work.", [
        "manage_users", "manage_settings", "manage_work", "view_studio",
    ], permissionIds);
    await ensureBrandRole(prisma, brandId, "Member", "Can look through the studio. Cannot change records, settings, or users.", [
        "view_studio",
    ], permissionIds);

    // Hash passwords
    const managerPassword = await bcrypt.hash("Manager@2025", 10);

    // Create Andy Galloway (Manager)
    logger.info("Creating Andy Galloway (Manager)...");
    const andyContact = await prisma.contacts.upsert({
        where: { email: "andy.galloway@projectflo.co.uk" },
        update: {
            first_name: "Andy",
            last_name: "Galloway",
                type: $Enums.contacts_type.Crew,
            brand_id: brandId,
        },
        create: {
            first_name: "Andy",
            last_name: "Galloway",
            email: "andy.galloway@projectflo.co.uk",
            type: $Enums.contacts_type.Crew,
            brand_id: brandId,
        },
    });

    const andyCrewMember = await prisma.crew.upsert({
        where: { contact_id: andyContact.id },
        update: { crew_color: "#2563EB" },
        create: { contact_id: andyContact.id, crew_color: "#2563EB" },
    });

    await prisma.userAccount.upsert({
        where: { contact_id: andyContact.id },
        update: { system_role_id: adminRole.id, password_hash: managerPassword },
        create: { contact_id: andyContact.id, system_role_id: adminRole.id, password_hash: managerPassword },
    });

    // Associate Andy with Moonrise Films brand
    await prisma.brandMember.upsert({
        where: {
            crew_id_brand_id: {
                crew_id: andyCrewMember.id,
                brand_id: brandId,
            },
        },
        update: { is_active: true },
        create: {
            crew_id: andyCrewMember.id,
            brand_id: brandId,
            is_active: true,
        },
    });

    // Create Corri Lee (Manager)
    logger.info("Creating Corri Lee (Manager)...");
    const corriContact = await prisma.contacts.upsert({
        where: { email: "corri.lee@projectflo.co.uk" },
        update: {
            first_name: "Corri",
            last_name: "Lee",
                type: $Enums.contacts_type.Crew,
            brand_id: brandId,
        },
        create: {
            first_name: "Corri",
            last_name: "Lee",
            email: "corri.lee@projectflo.co.uk",
            type: $Enums.contacts_type.Crew,
            brand_id: brandId,
        },
    });

    const corriCrewMember = await prisma.crew.upsert({
        where: { contact_id: corriContact.id },
        update: { crew_color: "#DB2777" },
        create: { contact_id: corriContact.id, crew_color: "#DB2777" },
    });

    await prisma.userAccount.upsert({
        where: { contact_id: corriContact.id },
        update: { system_role_id: adminRole.id, password_hash: managerPassword },
        create: { contact_id: corriContact.id, system_role_id: adminRole.id, password_hash: managerPassword },
    });

    // Associate Corri with Moonrise Films brand
    await prisma.brandMember.upsert({
        where: {
            crew_id_brand_id: {
                crew_id: corriCrewMember.id,
                brand_id: brandId,
            },
        },
        update: { is_active: true },
        create: {
            crew_id: corriCrewMember.id,
            brand_id: brandId,
            is_active: true,
        },
    });

    // ── Crew Job Role Assignments ─────────────────────────────────────────────
    logger.info('Assigning crew job roles...');

    const [directorRole, videographerRole, editorRole, producerRole, soundEngineerRole] = await Promise.all([
        prisma.job_roles.findUnique({ where: { name: 'director' } }),
        prisma.job_roles.findUnique({ where: { name: 'videographer' } }),
        prisma.job_roles.findUnique({ where: { name: 'editor' } }),
        prisma.job_roles.findUnique({ where: { name: 'producer' } }),
        prisma.job_roles.findUnique({ where: { name: 'sound_engineer' } }),
    ]);
    const danielAdminContact = await prisma.contacts.findUnique({
        where: { email: 'info@dhutchinson.co.uk' },
        include: { crew: true },
    });
    const danielAdminCrewMember = danielAdminContact?.crew ?? null;

    async function findBracket(jobRoleId: number | undefined, tierName: string) {
        if (!jobRoleId) return null;
        const bracket = await prisma.payment_brackets.findUnique({
            where: { job_role_id_name: { job_role_id: jobRoleId, name: tierName } },
        });
        return bracket?.id ?? null;
    }

    // Andy Galloway → Director (primary, lead) + Videographer (senior) + Sound Engineer (senior)
    if (directorRole) {
        const bracketId = await findBracket(directorRole.id, 'lead');
        await prisma.crewJobRole.upsert({
            where: { crew_id_job_role_id: { crew_id: andyCrewMember.id, job_role_id: directorRole.id } },
            update: { is_primary: true, payment_bracket_id: bracketId },
            create: { crew_id: andyCrewMember.id, job_role_id: directorRole.id, is_primary: true, payment_bracket_id: bracketId },
        });
        logger.created('Andy → Director (Lead)', undefined, 'verbose');
    }
    if (videographerRole) {
        const bracketId = await findBracket(videographerRole.id, 'senior');
        await prisma.crewJobRole.upsert({
            where: { crew_id_job_role_id: { crew_id: andyCrewMember.id, job_role_id: videographerRole.id } },
            update: { is_primary: false, payment_bracket_id: bracketId },
            create: { crew_id: andyCrewMember.id, job_role_id: videographerRole.id, is_primary: false, payment_bracket_id: bracketId },
        });
        logger.created('Andy → Videographer (Senior)', undefined, 'verbose');
    }
    if (soundEngineerRole) {
        const bracketId = await findBracket(soundEngineerRole.id, 'senior');
        await prisma.crewJobRole.upsert({
            where: { crew_id_job_role_id: { crew_id: andyCrewMember.id, job_role_id: soundEngineerRole.id } },
            update: { is_primary: false, payment_bracket_id: bracketId },
            create: { crew_id: andyCrewMember.id, job_role_id: soundEngineerRole.id, is_primary: false, payment_bracket_id: bracketId },
        });
        logger.created('Andy → Sound Engineer (Senior)', undefined, 'verbose');
    }

    // Corri Lee → Editor (primary, lead) + Producer (assistant — lowest bracket)
    if (editorRole) {
        const bracketId = await findBracket(editorRole.id, 'lead');
        await prisma.crewJobRole.upsert({
            where: { crew_id_job_role_id: { crew_id: corriCrewMember.id, job_role_id: editorRole.id } },
            update: { is_primary: true, payment_bracket_id: bracketId },
            create: { crew_id: corriCrewMember.id, job_role_id: editorRole.id, is_primary: true, payment_bracket_id: bracketId },
        });
        logger.created('Corri → Editor (Lead)', undefined, 'verbose');
    }
    if (producerRole) {
        const bracketId = await findBracket(producerRole.id, 'assistant');
        await prisma.crewJobRole.upsert({
            where: { crew_id_job_role_id: { crew_id: corriCrewMember.id, job_role_id: producerRole.id } },
            update: { is_primary: false, payment_bracket_id: bracketId },
            create: { crew_id: corriCrewMember.id, job_role_id: producerRole.id, is_primary: false, payment_bracket_id: bracketId },
        });
        logger.created('Corri → Producer (Assistant)', undefined, 'verbose');
    }

    // Default package-wizard crew preset for Moonrise.
    if (directorRole && editorRole && producerRole && videographerRole && soundEngineerRole) {
        const existingPreset = await prisma.crewPreset.findUnique({
            where: {
                brand_id_name: {
                    brand_id: brandId,
                    name: 'Core Production Team',
                },
            },
        });
        if (!existingPreset) {
            const existingDefaultPreset = await prisma.crewPreset.findFirst({
                where: { brand_id: brandId, is_default: true },
                select: { id: true },
            });
            const preset = await prisma.crewPreset.create({
                data: {
                    brand_id: brandId,
                    name: 'Core Production Team',
                    is_default: !existingDefaultPreset,
                    slots: {
                        create: [
                            { job_role_id: directorRole.id, crew_id: danielAdminCrewMember?.id ?? null, order_index: 0 },
                            { job_role_id: editorRole.id, crew_id: corriCrewMember.id, order_index: 1 },
                            { job_role_id: producerRole.id, crew_id: danielAdminCrewMember?.id ?? null, order_index: 2 },
                            { job_role_id: videographerRole.id, crew_id: andyCrewMember.id, order_index: 3 },
                            { job_role_id: soundEngineerRole.id, crew_id: andyCrewMember.id, order_index: 4 },
                        ],
                    },
                },
            });
            logger.created('Core Production Team preset', `Preset ${preset.is_default ? 'defaulted' : 'seeded'} for package wizard`, 'verbose');
        } else {
            logger.info('Core Production Team preset already exists; leaving it unchanged');
        }
    }

    // Default package-wizard equipment presets for Moonrise.
    if (videographerRole && soundEngineerRole) {
        const andyOwnedEquipment = await prisma.equipment.findMany({
            where: { owner_id: andyCrewMember.id },
            orderBy: [{ id: 'asc' }],
            select: { id: true, category: true },
        });
        let andyCameraIds = andyOwnedEquipment
            .filter((item) => item.category === EquipmentCategory.CAMERA)
            .slice(0, 3)
            .map((item) => item.id);
        let andyAudioIds = andyOwnedEquipment
            .filter((item) => item.category === EquipmentCategory.AUDIO)
            .slice(0, 2)
            .map((item) => item.id);

        // Inventory seed usually assigns brand_id only (no owner_id). Fill from brand pool so presets always seed.
        const fillFromBrand = async (category: EquipmentCategory, current: number[], max: number) => {
            if (current.length >= max) return current.slice(0, max);
            const exclude = current.length > 0 ? current : undefined;
            const extra = await prisma.equipment.findMany({
                where: {
                    brand_id: brandId,
                    category,
                    is_active: true,
                    ...(exclude?.length ? { id: { notIn: exclude } } : {}),
                },
                orderBy: [{ id: 'asc' }],
                take: max - current.length,
                select: { id: true },
            });
            return [...current, ...extra.map((row) => row.id)].slice(0, max);
        };

        andyCameraIds = await fillFromBrand(EquipmentCategory.CAMERA, andyCameraIds, 3);
        andyAudioIds = await fillFromBrand(EquipmentCategory.AUDIO, andyAudioIds, 2);

        const equipmentPresetsToSeed = [
            {
                name: 'Andy Galloway with 3 cameras',
                isDefault: true,
                slots: andyCameraIds.map((equipmentId, index) => ({
                    slot_type: 'CAMERA' as const,
                    equipment_id: equipmentId,
                    crew_id: andyCrewMember.id,
                    job_role_id: videographerRole.id,
                    order_index: index,
                })),
            },
            {
                name: 'Andy Galloway with 2 audio',
                isDefault: false,
                slots: andyAudioIds.map((equipmentId, index) => ({
                    slot_type: 'AUDIO' as const,
                    equipment_id: equipmentId,
                    crew_id: andyCrewMember.id,
                    job_role_id: soundEngineerRole.id,
                    order_index: index,
                })),
            },
        ];

        for (const preset of equipmentPresetsToSeed) {
            if (preset.slots.length === 0) {
                logger.info(`Skipping equipment preset "${preset.name}" because no matching equipment is available`);
                continue;
            }

            const existingPreset = await prisma.equipmentPreset.findUnique({
                where: {
                    brand_id_name: {
                        brand_id: brandId,
                        name: preset.name,
                    },
                },
            });

            if (existingPreset) {
                logger.info(`${preset.name} equipment preset already exists; leaving it unchanged`);
                continue;
            }

            if (preset.isDefault) {
                await prisma.equipmentPreset.updateMany({
                    where: { brand_id: brandId, is_default: true },
                    data: { is_default: false },
                });
            }

            await prisma.equipmentPreset.create({
                data: {
                    brand_id: brandId,
                    name: preset.name,
                    is_default: preset.isDefault,
                    slots: { create: preset.slots },
                },
            });
            logger.created(`${preset.name} equipment preset`, 'Preset seeded for package wizard', 'verbose');
        }
    }

    logger.success('Created 2 team members for Moonrise Films');
    logger.info('Managers: Andy Galloway (Director/Videographer/Sound Engineer), Corri Lee (Editor/Producer)');
    logger.info('Global admin (Daniel) has access via admin system');

    return {
        adminRole,
        teamMembers: [
            { contact: andyContact, crewMember: andyCrewMember },
            { contact: corriContact, crewMember: corriCrewMember }
        ]
    };
}

const STUDIO_PERMISSIONS = [
    { action_name: "manage_brand", description: "Change the brand" },
    { action_name: "manage_users", description: "Invite, edit, and archive people" },
    { action_name: "manage_settings", description: "Change studio settings the couple can see" },
    { action_name: "manage_work", description: "Change weddings, packages, and money" },
    { action_name: "view_studio", description: "Work in the studio" },
];

async function ensureStudioPermissions(db: PrismaClient) {
    const ids = new Map<string, number>();
    for (const permission of STUDIO_PERMISSIONS) {
        const row = await db.permissions.upsert({
            where: { action_name: permission.action_name },
            update: { description: permission.description },
            create: permission,
        });
        ids.set(permission.action_name, row.id);
    }
    return ids;
}

async function ensureBrandRole(
    db: PrismaClient,
    brandId: number,
    name: string,
    description: string,
    permissionNames: string[],
    permissionIds: Map<string, number>,
) {
    const existing = await db.systemRole.findFirst({ where: { brand_id: brandId, name } });
    const role = existing
        ? await db.systemRole.update({ where: { id: existing.id }, data: { description } })
        : await db.systemRole.create({ data: { brand_id: brandId, name, description } });

    await db.role_permissions.deleteMany({ where: { role_id: role.id } });
    await db.role_permissions.createMany({
        data: permissionNames.map((permissionName) => ({
            role_id: role.id,
            permission_id: permissionIds.get(permissionName)!,
        })),
    });
    return role;
}
