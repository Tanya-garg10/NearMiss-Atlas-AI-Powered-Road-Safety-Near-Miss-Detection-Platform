import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { AnalysisJob, ConflictEvent } from '../types/atlas';

export function exportReportPdf(payload: {
  generatedAt: string;
  jobs: AnalysisJob[];
  events: ConflictEvent[];
  disclaimer: string;
  scopeLabel: string;
}): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header band
  doc.setFillColor(23, 33, 43);
  doc.rect(0, 0, pageWidth, 64, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('NearMiss Atlas — Potential Conflict Analysis Report', 36, 30);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(210, 218, 226);
  doc.text(
    `Scope: ${payload.scopeLabel}   |   Generated: ${new Date(payload.generatedAt).toLocaleString()}`,
    36,
    48
  );

  // Summary counts
  const highCnt = payload.events.filter((e) => e.riskLevel === 'high').length;
  const medCnt = payload.events.filter((e) => e.riskLevel === 'medium').length;
  const lowCnt = payload.events.filter((e) => e.riskLevel === 'low').length;
  const trackedUsers = payload.jobs.reduce((acc, j) => acc + j.totalTrackedUsers, 0);

  doc.setTextColor(23, 33, 43);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Executive Summary', 36, 92);

  autoTable(doc, {
    startY: 100,
    margin: { left: 36, right: 36 },
    head: [['Analyses Included', 'Tracked Road Users', 'Potential Conflict Events', 'High Risk', 'Medium Risk', 'Low Risk']],
    body: [[
      String(payload.jobs.length),
      String(trackedUsers),
      String(payload.events.length),
      String(highCnt),
      String(medCnt),
      String(lowCnt),
    ]],
    theme: 'grid',
    headStyles: { fillColor: [29, 78, 137], textColor: 255, fontSize: 9 },
    bodyStyles: { fontSize: 10, halign: 'center' },
  });

  // Caveat / methodology disclaimer
  const afterSummaryY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 145;
  doc.setFillColor(248, 248, 245);
  doc.setDrawColor(226, 228, 223);
  doc.rect(36, afterSummaryY + 14, pageWidth - 72, 38, 'FD');
  doc.setTextColor(74, 89, 104);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  const disclaimerLines = doc.splitTextToSize(`Methodology Note: ${payload.disclaimer}`, pageWidth - 92);
  doc.text(disclaimerLines, 46, afterSummaryY + 28);

  // Events table
  doc.setTextColor(23, 33, 43);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Recorded Potential Conflict Events', 36, afterSummaryY + 76);

  const eventRows = payload.events.slice(0, 150).map((e) => [
    e.id,
    `${e.timestampSec.toFixed(1)}s`,
    e.riskLevel.toUpperCase(),
    `${e.primaryClass} #${e.primaryTrackId} / ${e.secondaryClass} #${e.secondaryTrackId}`,
    `${(e.minDistanceNorm * 100).toFixed(1)}% (${e.minDistancePx}px)`,
    e.ttcValid && e.ttcSec !== null ? `${e.ttcSec.toFixed(1)}s (est.)` : 'N/A',
    e.petValid && e.petSec !== null ? `${e.petSec.toFixed(1)}s (est.)` : 'N/A',
    e.zoneName || 'Outside zone',
    e.reason,
  ]);

  if (eventRows.length > 0) {
    autoTable(doc, {
      startY: afterSummaryY + 84,
      margin: { left: 36, right: 36 },
      head: [['Event ID', 'Time', 'Risk', 'Road Users', 'Img Separation', 'TTC', 'PET', 'Zone', 'Explanation']],
      body: eventRows,
      styles: { fontSize: 7.4, cellPadding: 4, overflow: 'linebreak' },
      headStyles: { fillColor: [23, 33, 43], textColor: 255, fontSize: 7.6 },
      columnStyles: {
        0: { cellWidth: 74 },
        1: { cellWidth: 38 },
        2: { cellWidth: 46 },
        3: { cellWidth: 105 },
        4: { cellWidth: 72 },
        5: { cellWidth: 52 },
        6: { cellWidth: 52 },
        7: { cellWidth: 82 },
        8: { cellWidth: 'auto' },
      },
    });
  } else {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(108, 122, 137);
    doc.text('No potential conflict events recorded for the selected scope.', 36, afterSummaryY + 98);
  }

  doc.save(`nearmiss-atlas-report-${Date.now()}.pdf`);
}
