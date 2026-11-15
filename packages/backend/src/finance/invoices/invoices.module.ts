import { Module, forwardRef } from '@nestjs/common';
import { InvoicesService } from './invoices.service';
import { BookingCloseoutService } from './booking-closeout.service';
import { InvoicesController } from './invoices.controller';
import { PrismaModule } from '../../platform/prisma/prisma.module';
import { TasksModule } from '../../workflow/tasks/tasks.module';
import { NotificationsModule } from '../../platform/notifications/notifications.module';
import { MailService } from '../../platform/auth/mail.service';

@Module({
  imports: [PrismaModule, forwardRef(() => TasksModule), NotificationsModule],
  controllers: [InvoicesController],
  providers: [InvoicesService, BookingCloseoutService, MailService],
  exports: [InvoicesService],
})
export class InvoicesModule { }
