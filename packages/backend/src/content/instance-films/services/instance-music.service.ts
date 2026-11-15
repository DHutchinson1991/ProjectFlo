import { Injectable, NotFoundException } from '@nestjs/common';
import { MusicType } from '@prisma/client';
import { PrismaService } from '../../../platform/prisma/prisma.service';
import { UpsertInstanceMusicDto } from '../dto/upsert-instance-music.dto';

@Injectable()
export class InstanceMusicService {
  constructor(private readonly prisma: PrismaService) {}

  async upsertSceneMusic(sceneId: number, dto: UpsertInstanceMusicDto) {
    const scene = await this.prisma.projectFilmScene.findUnique({ where: { id: sceneId }, select: { id: true } });
    if (!scene) throw new NotFoundException(`Instance scene ${sceneId} not found`);
    const data = this.fields(dto);
    return this.prisma.projectSceneMusic.upsert({
      where: { project_scene_id: sceneId },
      create: { project_scene_id: sceneId, ...data },
      update: data,
    });
  }

  async deleteSceneMusic(sceneId: number) {
    await this.prisma.projectSceneMusic.deleteMany({ where: { project_scene_id: sceneId } });
    return { deleted: true };
  }

  async upsertMomentMusic(momentId: number, dto: UpsertInstanceMusicDto) {
    const moment = await this.prisma.projectFilmSceneMoment.findUnique({ where: { id: momentId }, select: { id: true } });
    if (!moment) throw new NotFoundException(`Instance moment ${momentId} not found`);
    const data = {
      ...this.fields(dto),
      overrides_scene_music: dto.overrides_scene_music ?? true,
    };
    return this.prisma.projectMomentMusic.upsert({
      where: { project_moment_id: momentId },
      create: { project_moment_id: momentId, ...data },
      update: data,
    });
  }

  async deleteMomentMusic(momentId: number) {
    await this.prisma.projectMomentMusic.deleteMany({ where: { project_moment_id: momentId } });
    return { deleted: true };
  }

  private fields(dto: UpsertInstanceMusicDto) {
    return {
      music_name: dto.music_name.trim(),
      artist: dto.artist?.trim() || null,
      music_type: (dto.music_type as MusicType | undefined) ?? MusicType.MODERN,
    };
  }
}
