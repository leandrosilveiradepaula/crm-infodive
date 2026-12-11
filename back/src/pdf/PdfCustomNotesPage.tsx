import React from 'react';
import { DEFAULT_NOTES_TITLE } from '../exports/proposal-rules';
import { proposalDocumentPrimitives } from '../contracts/proposal-document-colors';
import { Page, View, Text } from '@react-pdf/renderer';
import type { PdfColors, PdfStyles } from './pdfStyles';

interface PdfCustomNotesPageProps {
    title: string;
    content: string;
    pdfColors: PdfColors;
    pdfStyles: PdfStyles;
}

export function PdfCustomNotesPage({ title, content, pdfColors, pdfStyles }: PdfCustomNotesPageProps) {
    if (!content?.trim()) {
        return null;
    }

    // Split content by newlines to render proper paragraphs
    const paragraphs = content.split('\n');

    return (
        <Page size="A4" style={[pdfStyles.page, { padding: '40 50' }]}>
            {/* Header */}
            <View style={{ marginBottom: 30 }}>
                <Text style={{ fontSize: 24, fontWeight: 'bold', color: pdfColors.primary, marginBottom: 8 }}>
                    {title || DEFAULT_NOTES_TITLE}
                </Text>
                <View style={{ width: 30, height: 3, backgroundColor: pdfColors.accent, borderRadius: 1.5 }} />
            </View>

            {/* Content properly formatted */}
            <View style={{ flex: 1 }}>
                {paragraphs.map((para, index) => (
                    // We render empty strings as spacing
                    <Text 
                        key={index} 
                        style={{ 
                            fontSize: 10, 
                            lineHeight: 1.6, 
                            color: proposalDocumentPrimitives.slate700,
                            marginBottom: para.trim() ? 8 : 4,
                            textAlign: 'justify' 
                        }}
                    >
                        {para}
                    </Text>
                ))}
            </View>
        </Page>
    );
}
