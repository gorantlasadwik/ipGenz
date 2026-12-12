import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ProviderAdapter } from '../providers/interfaces/provider.interface';
import { ObservabilityService } from '../observability/observability.service';

export interface SyncProgress {
  status: 'SYNCING' | 'COMPLETED' | 'ERROR' | 'STOPPED';
  step: string;
  message: string;
  totalItems: number;
  processedItems: number;
}

@Injectable()
export class SyncService {
  private readonly logger = new Logger(SyncService.name);
  private syncProgressMap = new Map<string, SyncProgress>();

  constructor(
    private prisma: PrismaService,
    private observability: ObservabilityService,
  ) {}

  getProgress(providerId: string) {
    return this.syncProgressMap.get(providerId);
  }

  stopSync(providerId: string) {
    const progress = this.getProgress(providerId);
    if (progress?.status === 'SYNCING') {
      progress.status = 'STOPPED';
      progress.message = 'Sync stopped by user.';
    }
  }

  async syncProvider(providerId: string, adapter: ProviderAdapter) {
    if (this.syncProgressMap.has(providerId)) return;
    const start = Date.now();
    const progress: SyncProgress = {
      status: 'SYNCING',
      step: 'Connecting to provider...',
      message: 'Fetching playlist files and streaming endpoints...',
      totalItems: 100,
      processedItems: 0
    };
    this.syncProgressMap.set(providerId, progress);

    const checkStopped = async () => progress.status === 'STOPPED';
    try {
      await this.prisma.provider.update({ where: { id: providerId }, data: { status: 'SYNCING' } });
      // Every write belongs only to the specific connection the owner selected.
      const liveCategories = await adapter.getLiveCategories();
      if (await checkStopped()) return;
      const channels = await adapter.getLiveChannels();
      if (await checkStopped()) return;
      progress.step = 'Loading movies';
      const movieCategories = await adapter.getMovieCategories();
      const movies = await adapter.getMovies();
      if (await checkStopped()) return;
      progress.step = 'Loading series';
      const seriesCategories = await adapter.getSeriesCategories();
      const series = await adapter.getSeries();
      if (await checkStopped()) return;
      if (!channels.length && !movies.length && !series.length) throw new Error('Empty catalog');

      const categories = (list: { providerCategoryId: string; name: string }[], items: unknown[]) => {
        const valid = list.filter(c => c.providerCategoryId && c.name);
        return valid.length || !items.length ? valid : [{ providerCategoryId: 'other', name: 'Uncategorized' }];
      };
      function unique<T extends { name: string }>(items: T[], id: (item: T) => string) {
        const byId = new Map<string, T>();
        for (const item of items) if (id(item) && item.name) byId.set(id(item), item);
        if (items.length && !byId.size) throw new Error('Invalid catalog');
        return Array.from(byId.values());
      }
      await this.runIncrementalSyncFor(
        providerId, categories(liveCategories, channels), unique(channels, c => c.providerStreamId),
        categories(movieCategories, movies), unique(movies, m => m.providerStreamId),
        categories(seriesCategories, series), unique(series, s => s.providerSeriesId), progress, checkStopped,
      );
      if (await checkStopped()) return;
      await this.prisma.provider.update({
        where: { id: providerId }, data: { lastSyncAt: new Date(), status: 'ACTIVE' },
      });
      this.observability.recordSyncTime(providerId, Date.now() - start);
    } catch {
      this.logger.warn('Provider sync did not complete for ' + providerId);
      await this.prisma.provider.updateMany({ where: { id: providerId }, data: { status: 'ERROR' } });
    } finally {
      this.syncProgressMap.delete(providerId);
      if (progress.status === 'STOPPED') {
        await this.prisma.provider.updateMany({ where: { id: providerId }, data: { status: 'ACTIVE' } });
      }
    }
  }

  private async runIncrementalSyncFor(
    providerId: string,
    liveCategories: any[],
    liveChannels: any[],
    movieCategories: any[],
    movies: any[],
    seriesCategories: any[],
    seriesList: any[],
    progress: SyncProgress,
    checkStopped: () => Promise<boolean>
  ) {
    const totalItems = liveChannels.length + movies.length + seriesList.length;
    progress.totalItems = totalItems;
    progress.processedItems = 0;

    // 1. Sync Categories
    progress.step = 'Syncing Categories';
    progress.message = 'Saving your catalog…';
    progress.message = 'Loading categories...';

    const uniqueLiveCats = Array.from(new Map(liveCategories.map(c => [c.providerCategoryId, c])).values());
    const uniqueMovieCats = Array.from(new Map(movieCategories.map(c => [c.providerCategoryId, c])).values());
    const uniqueSeriesCats = Array.from(new Map(seriesCategories.map(c => [c.providerCategoryId, c])).values());

    await Promise.all([
      uniqueLiveCats.length > 0 ? this.prisma.liveCategory.createMany({
        data: uniqueLiveCats.map(cat => ({ providerId, providerCategoryId: cat.providerCategoryId, name: cat.name })),
        skipDuplicates: true
      }) : Promise.resolve(),
      uniqueMovieCats.length > 0 ? this.prisma.movieCategory.createMany({
        data: uniqueMovieCats.map(cat => ({ providerId, providerCategoryId: cat.providerCategoryId, name: cat.name })),
        skipDuplicates: true
      }) : Promise.resolve(),
      uniqueSeriesCats.length > 0 ? this.prisma.seriesCategory.createMany({
        data: uniqueSeriesCats.map(cat => ({ providerId, providerCategoryId: cat.providerCategoryId, name: cat.name })),
        skipDuplicates: true
      }) : Promise.resolve(),
    ]);

    // Cleanup obsolete categories
    const activeLiveCatIds = new Set(uniqueLiveCats.map(c => c.providerCategoryId));
    const activeMovieCatIds = new Set(uniqueMovieCats.map(c => c.providerCategoryId));
    const activeSeriesCatIds = new Set(uniqueSeriesCats.map(c => c.providerCategoryId));

    const [dbLiveCats, dbMovieCats, dbSeriesCats] = await Promise.all([
      this.prisma.liveCategory.findMany({ where: { providerId } }),
      this.prisma.movieCategory.findMany({ where: { providerId } }),
      this.prisma.seriesCategory.findMany({ where: { providerId } })
    ]);

    const liveCatsToDelete = dbLiveCats.filter(c => !activeLiveCatIds.has(c.providerCategoryId)).map(c => c.id);
    const movieCatsToDelete = dbMovieCats.filter(c => !activeMovieCatIds.has(c.providerCategoryId)).map(c => c.id);
    const seriesCatsToDelete = dbSeriesCats.filter(c => !activeSeriesCatIds.has(c.providerCategoryId)).map(c => c.id);

    if (liveCatsToDelete.length > 0) await this.prisma.liveCategory.deleteMany({ where: { id: { in: liveCatsToDelete } } });
    if (movieCatsToDelete.length > 0) await this.prisma.movieCategory.deleteMany({ where: { id: { in: movieCatsToDelete } } });
    if (seriesCatsToDelete.length > 0) await this.prisma.seriesCategory.deleteMany({ where: { id: { in: seriesCatsToDelete } } });

    // Fetch updated category list to get maps
    const [updatedLiveCats, updatedMovieCats, updatedSeriesCats] = await Promise.all([
      this.prisma.liveCategory.findMany({ where: { providerId } }),
      this.prisma.movieCategory.findMany({ where: { providerId } }),
      this.prisma.seriesCategory.findMany({ where: { providerId } })
    ]);

    const liveCatIdMap = new Map(updatedLiveCats.map((c: any) => [c.providerCategoryId, c.id]));
    const movieCatIdMap = new Map(updatedMovieCats.map((c: any) => [c.providerCategoryId, c.id]));
    const seriesCatIdMap = new Map(updatedSeriesCats.map((c: any) => [c.providerCategoryId, c.id]));

    if (await checkStopped()) return;

    const batchSize = 1000;

    // 2. Ingest Channels
    progress.step = 'Syncing Live Channels';

    const existingChannels = await this.prisma.liveChannel.findMany({
      where: { providerId },
      select: { id: true, providerStreamId: true, liveCategoryId: true, streamUrl: true, name: true, logo: true }
    });
    const existingChanMap = new Map(existingChannels.map(c => [c.providerStreamId, c]));

    const incomingChannels = liveChannels
      .map(ch => ({
        providerId,
        liveCategoryId: liveCatIdMap.get(ch.providerCategoryId) || updatedLiveCats[0]?.id,
        providerStreamId: ch.providerStreamId,
        name: ch.name,
        logo: ch.logo || null,
        streamUrl: ch.streamUrl,
        epgId: null
      }))
      .filter(ch => ch.liveCategoryId);
    const channelsToInsert = incomingChannels.filter(ch => !existingChanMap.has(ch.providerStreamId));
    // Preserve bookmarks when a directory feed changes its URL.
    for (const channel of incomingChannels) {
      const previous = existingChanMap.get(channel.providerStreamId);
      if (!previous || !channel.providerStreamId.startsWith('iptv-org:')) continue;
      const { liveCategoryId, streamUrl, name, logo } = channel;
      if (previous.liveCategoryId === liveCategoryId && previous.streamUrl === streamUrl &&
          previous.name === name && previous.logo === logo) continue;
      if (await checkStopped()) return;
      await this.prisma.liveChannel.update({
        where: { id: previous.id, providerId }, data: { liveCategoryId, streamUrl, name, logo },
      });
    }

    const downloadedChanStreamIds = new Set(liveChannels.map(ch => ch.providerStreamId));
    const channelsToDelete = existingChannels
      .filter(ch => !downloadedChanStreamIds.has(ch.providerStreamId))
      .map(ch => ch.id);

    progress.processedItems += liveChannels.length - channelsToInsert.length;
    if (channelsToInsert.length > 0) {
      if (!await this.batchedInsert(this.prisma.liveChannel, channelsToInsert, batchSize, progress, checkStopped)) return;
    }

    if (channelsToDelete.length > 0) {
      for (let i = 0; i < channelsToDelete.length; i += batchSize) {
        const batch = channelsToDelete.slice(i, i + batchSize);
        await this.prisma.liveChannel.deleteMany({ where: { id: { in: batch } } });
      }
    }

    if (await checkStopped()) return;

    // 3. Ingest Movies
    progress.step = 'Syncing Movies';

    const existingMovies = await this.prisma.movie.findMany({
      where: { providerId },
      select: { id: true, providerStreamId: true }
    });
    const existingMovieMap = new Set(existingMovies.map(m => m.providerStreamId));

    const moviesToInsert = movies
      .map(m => ({
        providerId,
        movieCategoryId: movieCatIdMap.get(m.providerCategoryId) || updatedMovieCats[0]?.id,
        providerStreamId: m.providerStreamId,
        name: m.name,
        poster: Array.isArray(m.poster) ? (m.poster[0] || null) : (m.poster || null),
        backdrop: null,
        description: null,
        year: m.year || null,
        rating: Number.isFinite(m.rating) ? m.rating : null,
        duration: null,
        streamUrl: m.streamUrl
      }))
      .filter(m => m.movieCategoryId && !existingMovieMap.has(m.providerStreamId));

    const downloadedMovieStreamIds = new Set(movies.map(m => m.providerStreamId));
    const moviesToDelete = existingMovies
      .filter(m => !downloadedMovieStreamIds.has(m.providerStreamId))
      .map(m => m.id);

    progress.processedItems += movies.length - moviesToInsert.length;
    if (moviesToInsert.length > 0) {
      if (!await this.batchedInsert(this.prisma.movie, moviesToInsert, batchSize, progress, checkStopped)) return;
    }

    if (moviesToDelete.length > 0) {
      for (let i = 0; i < moviesToDelete.length; i += batchSize) {
        const batch = moviesToDelete.slice(i, i + batchSize);
        await this.prisma.movie.deleteMany({ where: { id: { in: batch } } });
      }
    }

    if (await checkStopped()) return;

    // 4. Ingest Series
    progress.step = 'Syncing TV Series';

    const existingSeries = await this.prisma.series.findMany({
      where: { providerId },
      select: { id: true, providerSeriesId: true }
    });
    const existingSeriesMap = new Set(existingSeries.map(s => s.providerSeriesId));

    const seriesToInsert = seriesList
      .map(s => ({
        providerId,
        seriesCategoryId: seriesCatIdMap.get(s.providerCategoryId) || updatedSeriesCats[0]?.id,
        providerSeriesId: s.providerSeriesId,
        name: s.name,
        poster: Array.isArray(s.poster) ? (s.poster[0] || null) : (s.poster || null),
        backdrop: Array.isArray(s.backdrop) ? (s.backdrop[0] || null) : (s.backdrop || null),
        description: s.description || null,
        year: s.year || null
      }))
      .filter(s => s.seriesCategoryId && !existingSeriesMap.has(s.providerSeriesId));

    const downloadedSeriesIds = new Set(seriesList.map(s => s.providerSeriesId));
    const seriesToDelete = existingSeries
      .filter(s => !downloadedSeriesIds.has(s.providerSeriesId))
      .map(s => s.id);

    progress.processedItems += seriesList.length - seriesToInsert.length;
    if (seriesToInsert.length > 0) {
      if (!await this.batchedInsert(this.prisma.series, seriesToInsert, batchSize, progress, checkStopped)) return;
    }

    if (seriesToDelete.length > 0) {
      for (let i = 0; i < seriesToDelete.length; i += batchSize) {
        const batch = seriesToDelete.slice(i, i + batchSize);
        await this.prisma.series.deleteMany({ where: { id: { in: batch } } });
      }
    }
  }

  private async batchedInsert(
    prismaModel: any,
    data: any[],
    batchSize: number,
    progress: SyncProgress,
    checkStopped: () => Promise<boolean>
  ): Promise<boolean> {
    for (let i = 0; i < data.length; i += batchSize) {
      if (await checkStopped()) return false;
      const batch = data.slice(i, i + batchSize);

      progress.message = `Saving items (${Math.min(progress.totalItems, i + batch.length)} / ${data.length})...`;

      await prismaModel.createMany({
        data: batch,
        skipDuplicates: true
      });

      progress.processedItems += batch.length;
    }
    return true;
  }
}
