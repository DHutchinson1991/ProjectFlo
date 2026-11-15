import { Controller, Get, Post, Body, Patch, Param, Delete, Headers, ParseIntPipe, UseGuards, ValidationPipe } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { InvoicesService } from './invoices.service';
import { BookingCloseoutService } from './booking-closeout.service';
import { CreateInvoiceDto } from './dto/create-invoice.dto';
import { UpdateInvoiceDto } from './dto/update-invoice.dto';
import { RecordPaymentDto } from './dto/record-payment.dto';

@UseGuards(AuthGuard('jwt'))
@Controller('api/inquiries/:inquiryId/invoices')
export class InvoicesController {
  constructor(
    private readonly invoicesService: InvoicesService,
    private readonly bookingCloseout: BookingCloseoutService,
  ) { }

  @Post('regenerate')
  async regenerate(
    @Param('inquiryId', ParseIntPipe) inquiryId: number,
    @Headers('x-brand-context') brandHeader: string,
  ) {
    const brandId = parseInt(brandHeader, 10);
    await this.invoicesService.autoGenerateFromQuoteMilestones(inquiryId, brandId);
    return { success: true };
  }

  @Post('repair')
  repair(@Param('inquiryId', ParseIntPipe) inquiryId: number) {
    return this.invoicesService.repairUnpaidInvoices(inquiryId);
  }

  @Post()
  create(
    @Param('inquiryId', ParseIntPipe) inquiryId: number,
    @Body(new ValidationPipe({ transform: true })) createInvoiceDto: CreateInvoiceDto
  ) {
    return this.invoicesService.create(inquiryId, createInvoiceDto);
  }

  @Get('closeout')
  getCloseout(@Param('inquiryId', ParseIntPipe) inquiryId: number) {
    return this.bookingCloseout.getCloseout(inquiryId);
  }

  @Post('booking-confirmation')
  sendBookingConfirmation(@Param('inquiryId', ParseIntPipe) inquiryId: number) {
    return this.bookingCloseout.sendBookingConfirmation(inquiryId);
  }

  @Get()
  findAll(@Param('inquiryId', ParseIntPipe) inquiryId: number) {
    return this.invoicesService.findAll(inquiryId);
  }

  @Get(':id')
  findOne(
    @Param('inquiryId', ParseIntPipe) inquiryId: number,
    @Param('id', ParseIntPipe) id: number
  ) {
    return this.invoicesService.findOne(inquiryId, id);
  }

  @Patch(':id')
  update(
    @Param('inquiryId', ParseIntPipe) inquiryId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ValidationPipe({ transform: true })) updateInvoiceDto: UpdateInvoiceDto
  ) {
    return this.invoicesService.update(inquiryId, id, updateInvoiceDto);
  }

  @Delete(':id')
  remove(
    @Param('inquiryId', ParseIntPipe) inquiryId: number,
    @Param('id', ParseIntPipe) id: number
  ) {
    return this.invoicesService.remove(inquiryId, id);
  }

  @Post(':id/email')
  sendByEmail(
    @Param('inquiryId', ParseIntPipe) inquiryId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.invoicesService.sendByEmail(inquiryId, id);
  }

  @Post(':id/receipt')
  sendReceipt(
    @Param('inquiryId', ParseIntPipe) inquiryId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.bookingCloseout.sendReceipt(inquiryId, id);
  }

  @Post(':id/payments')
  recordPayment(
    @Param('inquiryId', ParseIntPipe) inquiryId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ValidationPipe({ transform: true })) dto: RecordPaymentDto,
  ) {
    return this.invoicesService.recordPayment(inquiryId, id, dto);
  }

  @Delete(':id/payments/:paymentId')
  voidPayment(
    @Param('inquiryId', ParseIntPipe) inquiryId: number,
    @Param('id', ParseIntPipe) id: number,
    @Param('paymentId', ParseIntPipe) paymentId: number,
  ) {
    return this.invoicesService.voidPayment(inquiryId, id, paymentId);
  }
}
