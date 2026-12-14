import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { AppModule } from './app.module';
import { configureApp } from './bootstrap';
import { AppConfig } from './config/app-config.service';

/**
 * Single-service hosting (e.g. Render): when WEB_DIST_DIR points at the built web app,
 * the API moves under /api and also serves the PWA from the same origin, so the session
 * cookie stays first-party — the same layout nginx provides in docker-compose.
 */
function serveWebApp(app: NestExpressApplication, distDir: string): void {
  const indexHtml = join(distDir, 'index.html');
  const noCache = /(?:^|\/)(index\.html|sw\.js|registerSW\.js|manifest\.webmanifest)$/;
  app.setGlobalPrefix('api');
  app.useStaticAssets(distDir, {
    index: false,
    setHeaders: (res, path) => {
      if (noCache.test(path)) res.setHeader('Cache-Control', 'no-cache');
      else if (path.includes(`${join(distDir, 'assets')}`)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    },
  });
  // SPA fallback: any non-API GET that isn't a file returns the app shell.
  app.use((req: Request, res: Response, next: NextFunction) => {
    if ((req.method !== 'GET' && req.method !== 'HEAD') || req.path === '/api' || req.path.startsWith('/api/')) return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(indexHtml);
  });
}

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: true });
  app.useBodyParser('json', { limit: '1mb' });
  configureApp(app);

  const webDist = process.env.WEB_DIST_DIR ? resolve(process.env.WEB_DIST_DIR) : '';
  if (webDist && existsSync(join(webDist, 'index.html'))) {
    serveWebApp(app, webDist);
    Logger.log(`Serving web app from ${webDist}; API mounted at /api`, 'Bootstrap');
  }

  const config = app.get(AppConfig);
  await app.listen(config.get('PORT'));
  Logger.log(`Walletwise API listening on port ${config.get('PORT')} (${config.get('NODE_ENV')})`, 'Bootstrap');
}

void bootstrap();
