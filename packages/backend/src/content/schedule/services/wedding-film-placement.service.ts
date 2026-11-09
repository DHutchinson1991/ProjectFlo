import { BadRequestException, Inject, Injectable, NotFoundException, forwardRef } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../platform/prisma/prisma.service';
import { ProjectFilmCloneService } from '../../../workflow/projects/project-film-clone.service';
import {
  activityTemplateKey,
  ensureWeddingFilmTemplates,
  featureTemplateKey,
  highlightTemplateKey,
  isCeremonyFilmName,
  resolveWeddingFilmTemplate,
  weddingFilmTemplateCatalog,
} from '../../films/wedding-film-templates';

type Owner = { inquiryId?: number; projectId?: number };

type BookedFilm = { type?: string; activityName?: string };

@Injectable()
export class WeddingFilmPlacementService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(forwardRef(() => ProjectFilmCloneService))
    private readonly filmClone: ProjectFilmCloneService,
  ) {}

  async listTemplates(owner: Owner) {
    const brandId = await this.brandId(owner);
    await ensureWeddingFilmTemplates(this.prisma, brandId);
    const placed = await this.placedFilmIds(owner);
    const cameraCount = await this.bookedCameraCount(owner);
    const rows: Array<{
      key: string;
      name: string;
      filmType: string;
      activityName: string | null;
      cameraCount: number | null;
      placed: boolean;
    }> = [];
    for (const template of weddingFilmTemplateCatalog()) {
      const film = await this.prisma.film.findFirst({
        where: { brand_id: brandId, name: template.name },
        select: { id: true },
      });
      rows.push({
        key: template.key,
        name: template.name,
        filmType: template.filmType,
        activityName: template.activityName,
        cameraCount: isCeremonyFilmName(template.name) ? cameraCount : null,
        placed: film ? placed.has(film.id) : false,
      });
    }
    return rows;
  }

  async placeBooked(owner: Owner) {
    const existing = await this.prisma.projectFilm.count({ where: this.ownerWhere(owner) });
    if (existing > 0) return this.films(owner);

    const responses = await this.submissionResponses(owner);
    const selections = Array.isArray(responses.builder_films)
      ? (responses.builder_films as BookedFilm[])
      : [];
    if (selections.length === 0) return this.films(owner);

    const cameraCount = this.readCameraCount(responses.camera_count);
    for (const selection of selections) {
      const key = this.selectionKey(selection);
      if (!key) continue;
      await this.placeTemplate(owner, key, key.startsWith('activity:Ceremony') ? cameraCount : undefined);
    }
    return this.films(owner);
  }

  async placeTemplate(owner: Owner, key: string, cameraCount?: number) {
    const brandId = await this.brandId(owner);
    const template = await resolveWeddingFilmTemplate(this.prisma, brandId, key);
    if (!template) throw new NotFoundException('That film is not in the Moonrise library');

    const existing = await this.prisma.projectFilm.findFirst({
      where: { ...this.ownerWhere(owner), film_id: template.id },
    });
    if (existing) return this.films(owner);

    const orderIndex = await this.prisma.projectFilm.count({ where: this.ownerWhere(owner) });
    const cameras = isCeremonyFilmName(template.name)
      ? (cameraCount ?? await this.bookedCameraCount(owner))
      : null;

    const projectFilm = await this.prisma.projectFilm.create({
      data: {
        ...this.ownerFields(owner),
        film_id: template.id,
        order_index: orderIndex,
        camera_count: cameras != null && cameras > 1 ? cameras : null,
      },
    });

    await this.filmClone.cloneFilmContent(
      {
        projectFilmId: projectFilm.id,
        projectId: owner.projectId,
        inquiryId: owner.inquiryId,
      },
      template.id,
    );

    return this.films(owner);
  }

  async rename(projectFilmId: number, title: string) {
    const row = await this.prisma.projectFilm.findUnique({ where: { id: projectFilmId } });
    if (!row) throw new NotFoundException('Film not found');
    const trimmed = title.trim();
    return this.prisma.projectFilm.update({
      where: { id: projectFilmId },
      data: { title: trimmed.length > 0 ? trimmed : null },
      include: { film: { select: { id: true, name: true, film_type: true } } },
    });
  }

  private selectionKey(selection: BookedFilm): string | null {
    if (selection.type === 'MONTAGE') return highlightTemplateKey();
    if (selection.type === 'FEATURE') return featureTemplateKey();
    if (selection.type === 'ACTIVITY' && selection.activityName) {
      return activityTemplateKey(selection.activityName);
    }
    return null;
  }

  private async films(owner: Owner) {
    return this.prisma.projectFilm.findMany({
      where: this.ownerWhere(owner),
      include: { film: { select: { id: true, name: true, film_type: true } } },
      orderBy: { order_index: 'asc' },
    });
  }

  private async placedFilmIds(owner: Owner) {
    const rows = await this.prisma.projectFilm.findMany({
      where: this.ownerWhere(owner),
      select: { film_id: true },
    });
    return new Set(rows.map((row) => row.film_id));
  }

  private async brandId(owner: Owner): Promise<number> {
    if (owner.projectId) {
      const project = await this.prisma.projects.findUnique({
        where: { id: owner.projectId },
        select: { brand_id: true, inquiry_id: true },
      });
      if (!project) throw new NotFoundException('Project not found');
      if (project.brand_id) return project.brand_id;
      if (project.inquiry_id) return this.inquiryBrandId(project.inquiry_id);
    }
    if (owner.inquiryId) return this.inquiryBrandId(owner.inquiryId);
    throw new BadRequestException('A project or inquiry is required');
  }

  private async inquiryBrandId(inquiryId: number): Promise<number> {
    const inquiry = await this.prisma.inquiries.findUnique({
      where: { id: inquiryId },
      select: { contact: { select: { brand_id: true } } },
    });
    const brandId = inquiry?.contact.brand_id;
    if (!brandId) throw new NotFoundException('Inquiry not found');
    return brandId;
  }

  private async submissionResponses(owner: Owner): Promise<Record<string, unknown>> {
    const inquiryId = owner.inquiryId ?? await this.projectInquiryId(owner.projectId);
    if (!inquiryId) return {};
    const submission = await this.prisma.inquiry_wizard_submissions.findFirst({
      where: { inquiry_id: inquiryId },
      orderBy: { id: 'desc' },
      select: { responses: true },
    });
    return (submission?.responses as Record<string, unknown> | null) ?? {};
  }

  private async projectInquiryId(projectId?: number) {
    if (!projectId) return null;
    const project = await this.prisma.projects.findUnique({
      where: { id: projectId },
      select: { inquiry_id: true },
    });
    return project?.inquiry_id ?? null;
  }

  private async bookedCameraCount(owner: Owner) {
    const responses = await this.submissionResponses(owner);
    return this.readCameraCount(responses.camera_count);
  }

  private readCameraCount(value: unknown) {
    const count = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(count) && count > 0 ? Math.round(count) : 1;
  }

  private ownerWhere(owner: Owner): Prisma.ProjectFilmWhereInput {
    if (owner.projectId) return { project_id: owner.projectId };
    if (owner.inquiryId) return { inquiry_id: owner.inquiryId };
    throw new BadRequestException('A project or inquiry is required');
  }

  private ownerFields(owner: Owner) {
    if (owner.projectId) return { project_id: owner.projectId };
    if (owner.inquiryId) return { inquiry_id: owner.inquiryId };
    throw new BadRequestException('A project or inquiry is required');
  }
}
