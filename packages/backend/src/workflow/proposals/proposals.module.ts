import { Module, forwardRef } from '@nestjs/common';
import { ProposalsController } from './proposals.controller';
import { PublicProposalsController } from './public-proposals.controller';
import { ProposalCrudService } from './services/proposal-crud.service';
import { ProposalLifecycleService } from './services/proposal-lifecycle.service';
import { ProposalContentGeneratorService } from './services/proposal-content-generator.service';
import { PrismaModule } from '../../platform/prisma/prisma.module';
import { TasksModule } from '../tasks/tasks.module';
import { QuotesModule } from '../../finance/quotes/quotes.module';
import { ContractsModule } from '../../finance/contracts/contracts.module';
import { InvoicesModule } from '../../finance/invoices/invoices.module';
import { InquiryWizardModule } from '../inquiry-wizard/inquiry-wizard.module';
import { NotificationsModule } from '../../platform/notifications/notifications.module';

@Module({
    imports: [
        PrismaModule,
        TasksModule,
        QuotesModule,
        ContractsModule,
        InvoicesModule,
        forwardRef(() => InquiryWizardModule),
        NotificationsModule,
    ],
    controllers: [ProposalsController, PublicProposalsController],
    providers: [
        ProposalCrudService,
        ProposalLifecycleService,
        ProposalContentGeneratorService,
    ],
    exports: [ProposalCrudService, ProposalLifecycleService, ProposalContentGeneratorService],
})
export class ProposalsModule {}
