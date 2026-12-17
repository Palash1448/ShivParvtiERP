import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type { Branch, BusinessSettings, Invoice } from '@/types/erp';
import { formatIndianDate } from './format';

function pdfINR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `Rs. ${new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 2,
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
  }).format(safe)}`;
}

export function exportToCSV(filename: string, rows: Record<string, unknown>[]) {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const escape = (val: unknown) => {
    const str = val === null || val === undefined ? '' : String(val);
    return `"${str.replace(/"/g, '""')}"`;
  };
  const csv = [headers.join(','), ...rows.map((r) => headers.map((h) => escape(r[h])).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, filename.endsWith('.csv') ? filename : `${filename}.csv`);
}

export function exportToExcel(filename: string, sheetName: string, rows: Record<string, unknown>[]) {
  const worksheet = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Message: 'No records' }]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));
  const out = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(blob, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function exportTableToPDF(params: {
  filename: string;
  title: string;
  subtitle?: string;
  columns: string[];
  rows: (string | number)[][];
  summaryLines?: string[];
}) {
  const doc = new jsPDF({ orientation: params.columns.length > 6 ? 'landscape' : 'portrait' });
  doc.setFontSize(16);
  doc.setTextColor(30, 41, 59);
  doc.text(params.title, 14, 18);

  if (params.subtitle) {
    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139);
    doc.text(params.subtitle, 14, 25);
  }

  autoTable(doc, {
    head: [params.columns],
    body: params.rows,
    startY: params.subtitle ? 31 : 25,
    styles: { fontSize: 8.5, cellPadding: 3, textColor: [30, 41, 59] },
    headStyles: { fillColor: [37, 99, 235], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  if (params.summaryLines?.length) {
    const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 40;
    doc.setFontSize(10);
    doc.setTextColor(30, 41, 59);
    params.summaryLines.forEach((line, idx) => {
      doc.text(line, 14, finalY + 10 + idx * 6);
    });
  }

  doc.save(params.filename.endsWith('.pdf') ? params.filename : `${params.filename}.pdf`);
}

export function downloadInvoicePDF(
  invoice: Invoice,
  settings: BusinessSettings,
  branch?: Branch | null
) {
  const doc = new jsPDF();

  // Header
  doc.setFillColor(37, 99, 235);
  doc.rect(0, 0, 210, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text(settings.businessName || 'Shiv Parvati Xerox & Printing', 14, 13);
  doc.setFontSize(9.5);
  doc.text(settings.tagline || 'Printing, Xerox, Corporate Gifting & Stationery', 14, 20);
  doc.setFontSize(14);
  doc.text('TAX INVOICE', 196, 15, { align: 'right' });

  // Branch & Invoice Metadata
  doc.setTextColor(30, 41, 59);
  doc.setFontSize(10);
  doc.text(`Branch: ${branch?.name || invoice.branchName}`, 14, 38);
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  if (branch?.address) doc.text(`${branch.address}, ${branch.city}`, 14, 43);
  doc.text(`Phone: ${branch?.phone || settings.phone} | GSTIN: ${settings.gstin || 'N/A'}`, 14, 48);

  doc.setTextColor(30, 41, 59);
  doc.setFontSize(9.5);
  doc.text(`Invoice No: ${invoice.invoiceNumber}`, 196, 38, { align: 'right' });
  doc.text(`Order No: ${invoice.orderNumber}`, 196, 43, { align: 'right' });
  doc.text(`Date: ${formatIndianDate(invoice.issuedAt)}`, 196, 48, { align: 'right' });

  // Bill To
  doc.setDrawColor(226, 232, 240);
  doc.line(14, 54, 196, 54);
  doc.setFontSize(10);
  doc.setTextColor(100, 116, 139);
  doc.text('BILL TO', 14, 62);
  doc.setTextColor(30, 41, 59);
  doc.setFontSize(11);
  doc.text(invoice.customerName, 14, 68);
  doc.setFontSize(9);
  if (invoice.customerCompany) doc.text(invoice.customerCompany, 14, 73);
  if (invoice.customerPhone) {
    doc.text(`Phone: ${invoice.customerPhone}`, 14, invoice.customerCompany ? 78 : 73);
  }
  if (invoice.customerAddress) {
    doc.text(invoice.customerAddress, 14, invoice.customerCompany ? 83 : 78);
  }

  const statusLabel =
    invoice.paymentStatus === 'paid'
      ? 'PAID'
      : invoice.paymentStatus === 'partially_paid'
      ? 'PARTIALLY PAID'
      : 'UNPAID';
  doc.setFontSize(10);
  doc.text(`Status: ${statusLabel}`, 196, 68, { align: 'right' });

  const tableBody =
    invoice.items && invoice.items.length > 0
      ? invoice.items.map((item) => [
          item.productName,
          item.serviceGroup,
          String(item.quantity),
          pdfINR(item.unitPrice),
          pdfINR(item.lineTotal),
        ])
      : [
          [
            invoice.productName,
            invoice.serviceGroup,
            String(invoice.quantity),
            pdfINR(invoice.unitPrice),
            pdfINR(invoice.subtotal),
          ],
        ];

  // Line item table
  autoTable(doc, {
    startY: 92,
    head: [['Description', 'Category', 'Qty', 'Unit Price', 'Line Total']],
    body: tableBody,
    headStyles: { fillColor: [248, 250, 252], textColor: [30, 41, 59], lineColor: [226, 232, 240] },
    styles: { fontSize: 9.5, cellPadding: 4, textColor: [30, 41, 59] },
  });

  const finalY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 120) + 10;

  // Summary totals right aligned
  const summaryXLabel = 140;
  const summaryXVal = 196;
  doc.setFontSize(9.5);
  doc.text('Subtotal:', summaryXLabel, finalY);
  doc.text(pdfINR(invoice.subtotal), summaryXVal, finalY, { align: 'right' });

  doc.text('Discount:', summaryXLabel, finalY + 6);
  doc.text(`- ${pdfINR(invoice.discount)}`, summaryXVal, finalY + 6, { align: 'right' });

  const hasGst = invoice.gstAmount > 0 || invoice.gstRate > 0;
  let cursorY = finalY + 12;
  if (hasGst) {
    doc.text(`GST (${invoice.gstRate}%):`, summaryXLabel, cursorY);
    doc.text(pdfINR(invoice.gstAmount), summaryXVal, cursorY, { align: 'right' });
    cursorY += 6;
  }

  doc.setDrawColor(226, 232, 240);
  doc.line(summaryXLabel, cursorY - 2, summaryXVal, cursorY - 2);

  doc.setFontSize(11);
  doc.text('Total Amount:', summaryXLabel, cursorY + 5);
  doc.text(pdfINR(invoice.totalAmount), summaryXVal, cursorY + 5, { align: 'right' });

  doc.setFontSize(9.5);
  doc.setTextColor(22, 163, 74);
  doc.text('Paid Amount:', summaryXLabel, cursorY + 12);
  doc.text(pdfINR(invoice.paidAmount), summaryXVal, cursorY + 12, { align: 'right' });

  doc.setTextColor(invoice.remainingBalance > 0 ? 220 : 30, invoice.remainingBalance > 0 ? 38 : 41, 59);
  doc.text('Balance Due:', summaryXLabel, cursorY + 18);
  doc.text(pdfINR(invoice.remainingBalance), summaryXVal, cursorY + 18, { align: 'right' });

  // Footer
  doc.setTextColor(100, 116, 139);
  doc.setFontSize(8.5);
  doc.text(
    settings.invoiceFooterNote || 'Thank you for your business! Subject to local jurisdiction.',
    14,
    278
  );

  doc.save(`${invoice.invoiceNumber}.pdf`);
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
