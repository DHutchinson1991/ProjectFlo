import { PrismaService } from '../../platform/prisma/prisma.service';
import { MomentTemplate } from './moment-suggestions';

export type MomentTemplateSource = {
  versionId: number | null;
  status: 'PUBLISHED' | 'DRAFT' | 'ARCHIVED' | 'NONE';
  name: string | null;
  eventCategory: string | null;
};

export type MomentTemplateSet = {
  source: MomentTemplateSource;
  /** Every activity on the chosen blueprint, including activities with no moments. */
  activityNames: string[];
  templates: MomentTemplate[];
};

const emptySource: MomentTemplateSource = { versionId: null, status: 'NONE', name: null, eventCategory: null };

export async function momentTemplatesForPackage(prisma: PrismaService, packageId: number): Promise<MomentTemplateSet> {
  const pkg = await prisma.service_packages.findUnique({
    where: { id: packageId },
    select: { source_day_blueprint_version_id: true, brand_id: true, event_category: true },
  });
  if (!pkg) return { source: emptySource, activityNames: [], templates: [] };
  let versionId = pkg.source_day_blueprint_version_id;
  if (!versionId) {
    const published = await prisma.dayBlueprintVersion.findFirst({
      where: {
        status: 'PUBLISHED',
        day_blueprint: {
          brand_id: pkg.brand_id,
          is_active: true,
          ...(pkg.event_category ? { event_category: pkg.event_category } : {}),
        },
      },
      orderBy: { published_at: 'desc' },
      select: { id: true },
    });
    versionId = published?.id ?? null;
  }
  if (!versionId) return { source: emptySource, activityNames: [], templates: [] };
  const version = await prisma.dayBlueprintVersion.findUnique({
    where: { id: versionId },
    select: { id: true, status: true, day_blueprint: { select: { display_name: true, event_category: true } } },
  });
  const rows = await prisma.dayBlueprintActivity.findMany({
    where: { day: { day_blueprint_version_id: versionId } },
    include: { moments: { orderBy: { order_index: 'asc' } } },
  });
  return {
    source: {
      versionId,
      status: version?.status ?? 'NONE',
      name: version?.day_blueprint.display_name ?? null,
      eventCategory: version?.day_blueprint.event_category ?? null,
    },
    activityNames: rows.map((activity) => activity.name),
    templates: rows.flatMap((activity) => activity.moments.map((moment) => ({
      activityName: activity.name,
      name: moment.name,
      description: moment.description,
      durationSeconds: moment.duration_seconds,
      orderIndex: moment.order_index,
    }))),
  };
}
