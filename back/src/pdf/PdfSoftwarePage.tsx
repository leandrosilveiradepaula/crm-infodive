import type { PdfBrand } from './pdfBrand';
import { proposalDocumentPrimitives } from '../contracts/proposal-document-colors';
import React from 'react';
import { Page, View, Text, Image } from '@react-pdf/renderer';
import { PdfColors, type PdfStyles } from './pdfStyles';
import { licenseSpecLines, productName, softwareContent } from '../exports/proposal-rules';
import type { DealProduct } from '../contracts/deal';

interface PdfSoftwarePageProps {
    brand: PdfBrand;
    products: DealProduct[];
    simplifiedProductNames?: Record<string, string>;
    softwareHighlights?: Array<{ title: string; value: string }>;
    benefitTiles?: Array<{ value: string; label: string }>;
    pdfColors: PdfColors;
    pdfStyles: PdfStyles;
}

export function PdfSoftwarePage({ brand, products, simplifiedProductNames = {}, softwareHighlights, benefitTiles, pdfColors, pdfStyles }: PdfSoftwarePageProps) {
    const content = softwareContent(products, softwareHighlights, benefitTiles);
    if (!content) return null;
    const { items: softwareProducts, main: mainSoftware, mainSpecs: techSpecs, highlights, tiles } = content;

    const tileColors = [
        { bg: proposalDocumentPrimitives.sky50, border: proposalDocumentPrimitives.blue200, text: pdfColors.primary },
        { bg: proposalDocumentPrimitives.red50, border: proposalDocumentPrimitives.red200, text: pdfColors.accent },
        { bg: proposalDocumentPrimitives.green50, border: proposalDocumentPrimitives.green200, text: proposalDocumentPrimitives.green600 },
    ];

    return (
        <Page size="A4" style={pdfStyles.page} wrap>
            {/* Top gradient bar */}
            <View style={{ position: 'absolute', top: 0, left: 0, width: '50%', height: 6, backgroundColor: pdfColors.accent }} />
            <View style={{ position: 'absolute', top: 0, left: '50%', width: '50%', height: 6, backgroundColor: pdfColors.primary }} />
            {/* Main Content */}
            <View>
                {/* Header */}
                <View style={{ marginBottom: 24 }}>
                    <View style={pdfStyles.logoRow}>
                        <Image src={brand.logoSrc} style={pdfStyles.logo} />
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6 }}>
                        <Text style={pdfStyles.sectionTitle}>
                            Software &
                        </Text>
                        <Text style={[pdfStyles.sectionTitle, pdfStyles.sectionTitleAccent, { flexWrap: 'nowrap' }]}>
                            Licenciamento
                        </Text>
                    </View>
                    <View style={pdfStyles.titleUnderline} />
                </View>

                {/* ══ Main Software Card ══ */}
                <View wrap={false} style={{
                    backgroundColor: pdfColors.primary,
                    padding: 28,
                    borderRadius: 12,
                    marginBottom: 24,
                }}>
                    {/* Product Name */}
                    <Text style={{
                        fontSize: 18,
                        fontWeight: 'bold',
                        color: proposalDocumentPrimitives.paperWhite,
                        marginBottom: 16,
                    }}>
                        {productName(mainSoftware, simplifiedProductNames)}
                    </Text>

                    {/* Two-column highlights */}
                    <View style={{ flexDirection: 'row', gap: 20 }}>
                        {highlights.map((h, i) => (
                            <View key={i} style={{ flex: 1 }}>
                                <Text style={{
                                    fontSize: 12,
                                    fontWeight: 'bold',
                                    color: pdfColors.accent,
                                    marginBottom: 8,
                                }}>
                                    {h.title}:
                                </Text>
                                <Text style={{
                                    fontSize: 11,
                                    color: proposalDocumentPrimitives.gray200,
                                    lineHeight: 1.6,
                                }}>
                                    {h.value}
                                </Text>
                            </View>
                        ))}
                    </View>

                    {/* Especificações Técnicas */}
                    {techSpecs.length > 0 && (
                        <View style={{
                            marginTop: 18,
                            padding: 14,
                            backgroundColor: 'rgba(255, 255, 255, 0.05)',
                            borderRadius: 10,
                            borderWidth: 1,
                            borderColor: 'rgba(255, 255, 255, 0.1)',
                        }}>
                            <View style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 8,
                                marginBottom: 12,
                            }}>
                                <View style={{
                                    width: 4,
                                    height: 12,
                                    backgroundColor: pdfColors.accent,
                                    borderRadius: 2,
                                }} />
                                <Text style={{
                                    fontSize: 10,
                                    fontWeight: 'bold',
                                    color: proposalDocumentPrimitives.paperWhite,
                                    textTransform: 'uppercase',
                                    letterSpacing: 1,
                                }}>
                                    Especificações Técnicas:
                                </Text>
                            </View>
                            {techSpecs.map((spec, idx) => (
                                <View key={idx} style={{
                                    flexDirection: 'row',
                                    alignItems: 'flex-start',
                                    marginBottom: 8,
                                    paddingLeft: 4,
                                }}>
                                    <View style={{
                                        width: 6,
                                        height: 6,
                                        borderRadius: 3,
                                        backgroundColor: pdfColors.accent,
                                        marginTop: 4,
                                        marginRight: 10,
                                    }} />
                                    {spec.qty > 1 && (
                                        <Text style={{
                                            fontSize: 11,
                                            color: pdfColors.accent,
                                            fontWeight: 'bold',
                                            marginRight: 6,
                                        }}>
                                            {spec.qty}x
                                        </Text>
                                    )}
                                    <Text style={{
                                        fontSize: 11,
                                        color: proposalDocumentPrimitives.gray100,
                                        flex: 1,
                                        lineHeight: 1.4,
                                    }}>
                                        {spec.description}
                                    </Text>
                                </View>
                            ))}
                        </View>
                    )}
                </View>

                {/* ══ Benefit Tiles ══ */}
                <View wrap={false} style={{ flexDirection: 'row', gap: 16, marginBottom: 24 }}>
                    {tiles.map((tile, idx) => {
                        const tc = tileColors[idx % tileColors.length];
                        const isItalic = tile.value.toLowerCase() === 'zero' || tile.value.toLowerCase() === 'ilimitado';
                        return (
                            <View key={idx} style={{
                                flex: 1,
                                paddingVertical: 20,
                                paddingHorizontal: 12,
                                backgroundColor: tc.bg,
                                borderRadius: 12,
                                alignItems: 'center',
                                borderWidth: 1,
                                borderColor: tc.border,
                            }}>
                                <Text style={{
                                    fontSize: 32,
                                    fontFamily: isItalic ? 'Helvetica-BoldOblique' : 'Helvetica-Bold',
                                    color: tc.text,
                                    marginBottom: 10,
                                }}>
                                    {tile.value}
                                </Text>
                                <Text style={{
                                    fontSize: 9,
                                    color: proposalDocumentPrimitives.gray600,
                                    fontWeight: 'bold',
                                    textTransform: 'uppercase',
                                    textAlign: 'center',
                                    letterSpacing: 0.3,
                                }}>
                                    {tile.label}
                                </Text>
                            </View>
                        );
                    })}
                </View>

                {/* ══ Additional Software Items ══ */}
                {softwareProducts.length > 1 && (
                    <View wrap={false}>
                        <View style={{
                            flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12,
                        }}>
                            <View style={{ width: 4, height: 14, backgroundColor: proposalDocumentPrimitives.green600, borderRadius: 2 }} />
                            <Text style={{ fontSize: 13, fontWeight: 'bold', color: pdfColors.primary, textTransform: 'uppercase' }}>
                                Itens de Licenciamento Adicional
                            </Text>
                        </View>
                        {softwareProducts.map((p, idx) => (
                            <View key={idx} wrap={false} style={{
                                flexDirection: 'row', paddingVertical: 8, paddingHorizontal: 12,
                                borderBottomWidth: 1, borderBottomColor: proposalDocumentPrimitives.gray200,
                                alignItems: 'flex-start',
                            }}>
                                <View style={{ flex: 1, paddingRight: 10 }}>
                                    <Text style={{ fontSize: 11, fontWeight: 'bold', color: proposalDocumentPrimitives.gray700, marginBottom: 2 }}>{productName(p, simplifiedProductNames)}</Text>

                                    {/* Render Product Specs */}
                                    {(() => {
                                        const specsLines = licenseSpecLines(p);
                                        if (specsLines.length > 0) {
                                            return (
                                                <View style={{ marginTop: 4, paddingLeft: 4, display: 'flex', flexDirection: 'column', gap: 2 }}>
                                                    {specsLines.map((spec, sIdx) => (
                                                        <View key={sIdx} style={{ flexDirection: 'row', alignItems: 'flex-start', flexWrap: 'wrap' }}>
                                                            <Text style={{ fontSize: 9, color: proposalDocumentPrimitives.defaultPrimary, marginRight: 3, marginTop: -0.5 }}>{spec.qty}x</Text>
                                                            <Text style={{ fontSize: 8.5, color: proposalDocumentPrimitives.slate500, flex: 1, lineHeight: 1.2 }}>
                                                                {spec.description}
                                                            </Text>
                                                        </View>
                                                    ))}
                                                </View>
                                            );
                                        }
                                        return null;
                                    })()}
                                </View>
                                <View style={{ width: 40, alignItems: 'center' }}>
                                    <Text style={{ fontSize: 10, color: proposalDocumentPrimitives.slate500 }}>x{p.quantity || 1}</Text>
                                </View>
                            </View>
                        ))}
                    </View>
                )}

            </View>

            {/* Fixed Footer — repeats on every page */}
            <View fixed style={{
                position: 'absolute', bottom: 20, left: 60, right: 60,
                paddingTop: 8,
                borderTopWidth: 1,
                borderTopColor: proposalDocumentPrimitives.slate100,
                alignItems: 'center',
            }}>
                <Text style={pdfStyles.footerText}>{brand.name} - Confidencial</Text>
            </View>
        </Page>
    );
}
