import "./register-paths";
import { HttpAdapterHost, NestFactory } from "@nestjs/core";
import { Logger, ValidationPipe } from "@nestjs/common";
import { NestExpressApplication } from "@nestjs/platform-express";
import { join } from "path";
import { AppModule } from "./app.module";
import { DatabaseUnavailableFilter } from "./platform/prisma/database-unavailable.filter";

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true, // Required for Stripe webhook signature verification
  });
  app.enableCors();

  // Serve uploaded files (AI shot previews, etc.) at /uploads/*
  app.useStaticAssets(join(process.cwd(), 'uploads'), { prefix: '/uploads/' });

  // Add global validation pipe
  app.useGlobalPipes(new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: false,
  }));

  app.useGlobalFilters(new DatabaseUnavailableFilter(app.get(HttpAdapterHost).httpAdapter));

  const port = Number(process.env.PORT ?? 3002);
  try {
    await app.listen(port);
  } catch (error) {
    if ((error as { code?: string }).code === 'EADDRINUSE') {
      Logger.error(
        `Port ${port} is already in use, almost always by another Project Flo backend. ` +
          'Run `pnpm dev:health` to check it, or `pnpm dev:stop` to stop the other session.',
        'Bootstrap',
      );
      await app.close().catch(() => undefined);
      process.exit(1);
    }
    throw error;
  }
}
void bootstrap();
