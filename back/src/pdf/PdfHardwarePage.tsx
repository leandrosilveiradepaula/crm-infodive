import type { PdfBrand } from './pdfBrand';
import { proposalDocumentPrimitives } from '../contracts/proposal-document-colors';
import React from 'react';
import { Page, View, Text, Image } from '@react-pdf/renderer';
import { PdfColors, type PdfStyles } from './pdfStyles';
import { HARDWARE_GROUP_TITLES, hardwareContent, productName, showsSku, specLines } from '../exports/proposal-rules';
import type { DealProduct } from '../contracts/deal';

interface PdfHardwarePageProps {
    brand: PdfBrand;
    products: DealProduct[];
    simplifiedProductNames?: Record<string, string>;
    pdfColors: PdfColors;
    pdfStyles: PdfStyles;
}

export function PdfHardwarePage({ brand, products, simplifiedProductNames = {}, pdfColors, pdfStyles }: PdfHardwarePageProps) {
    const content = hardwareContent(products);
    if (!content) return null;
    const { hardware: hw, support, services, highlighted: allHighlightedSpecs } = content;

    const renderProductList = (items: DealProduct[], title: string, color: string) => {
        if (items.length === 0) return null;

        const showSkuColumn = showsSku(items);

        return (
            <View wrap={false} style={{ marginBottom: 20 }}>
                <View style={{
                    flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10,
                }}>
                    <View style={{ width: 4, height: 14, backgroundColor: color, borderRadius: 2 }} />
                    <Text style={{
                        fontSize: 14, fontWeight: 'bold', color: pdfColors.primary,
                        textTransform: 'uppercase',
                    }}>
                        {title}
                    </Text>
                </View>

                {/* Technical Summary Grid (The "GRID") specifically for Hardware */}
                {title === HARDWARE_GROUP_TITLES.hardware && allHighlightedSpecs.length > 0 && (
                    <View wrap={false} style={{
                        flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12,
                        backgroundColor: proposalDocumentPrimitives.slate100, padding: 10, borderRadius: 10,
                        borderWidth: 1, borderColor: proposalDocumentPrimitives.slate300
                    }}>
                        {allHighlightedSpecs.map((spec, i) => (
                            <View key={i} style={{
                                width: '31%', backgroundColor: pdfColors.white, padding: 8,
                                borderRadius: 6, borderWidth: 1, borderColor: proposalDocumentPrimitives.slate300,
                                alignItems: 'center', justifyContent: 'center'
                            }}>
                                <Text style={{ fontSize: 7.5, color: pdfColors.textLight, textTransform: 'uppercase', fontWeight: 'bold', marginBottom: 2 }}>
                                    {spec.label}
                                </Text>
                                <Text style={{ fontSize: 11, color: pdfColors.primary, fontWeight: 'black', textAlign: 'center' }}>
                                    {spec.value}
                                </Text>
                            </View>
                        ))}
                    </View>
                )}

                {/* Table Header */}
                <View style={{
                    flexDirection: 'row', paddingVertical: 6, paddingHorizontal: 16,
                    borderBottomWidth: 1, borderBottomColor: pdfColors.border,
                }}>
                    <View style={{ flex: 1, paddingRight: 10 }}>
                        <Text style={{ fontSize: 9, fontWeight: 'bold', color: pdfColors.primary, textTransform: 'uppercase' }}>Descrição</Text>
                    </View>
                    {showSkuColumn && (
                        <View style={{ width: 80 }}>
                            <Text style={{ fontSize: 9, fontWeight: 'bold', color: pdfColors.primary, textTransform: 'uppercase' }}>SKU</Text>
                        </View>
                    )}
                    <View style={{ width: 40, alignItems: 'center' }}>
                        <Text style={{ fontSize: 9, fontWeight: 'bold', color: pdfColors.primary, textTransform: 'uppercase' }}>Qtd</Text>
                    </View>
                </View>

                {items.map((product, idx) => (
                    <View key={idx} wrap={false} style={{
                        flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 8,
                        paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: pdfColors.border,
                        backgroundColor: idx % 2 === 0 ? pdfColors.white : pdfColors.bgLight,
                    }}>
                        {/* Name and Specs */}
                        <View style={{ flex: 1, paddingRight: 10 }}>
                            <Text style={{ fontSize: 11, fontWeight: 'semibold', color: pdfColors.text, marginBottom: 2 }}>
                                {productName(product, simplifiedProductNames)}
                            </Text>
                            {product.duration && product.duration_unit && (
                                <Text style={{ fontSize: 9, color: pdfColors.green, fontStyle: 'italic', fontWeight: 'bold', marginBottom: 2 }}>
                                    (Válido por {product.duration} {product.duration_unit})
                                </Text>
                            )}

                            {/* Render Product Specs */}
                            {(() => {
                                const specsLines = specLines(product);
                                if (specsLines.length > 0) {
                                    return (
                                        <View style={{ marginTop: 4, paddingLeft: 4, display: 'flex', flexDirection: 'column', gap: 2 }}>
                                            {specsLines.map((spec, sIdx) => (
                                                <View key={sIdx} style={{ flexDirection: 'row', alignItems: 'flex-start', flexWrap: 'wrap' }}>
                                                    <Text style={{ fontSize: 10, color: pdfColors.primary, marginRight: 3, marginTop: -0.5 }}>{spec.qty}x</Text>
                                                    <Text style={{ fontSize: 9.5, color: pdfColors.textLight, flex: 1, lineHeight: 1.2 }}>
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
                        {/* SKU */}
                        {showSkuColumn && (
                            <View style={{ width: 80 }}>
                                <Text style={{ fontSize: 10, color: pdfColors.textLight }}>
                                    {product.show_sku_on_proposal !== false ? (product.sku || '-') : ''}
                                </Text>
                            </View>
                        )}
                        {/* Qty */}
                        <View style={{ width: 40, alignItems: 'center' }}>
                            <Text style={{ fontSize: 11, fontWeight: 'bold', color: pdfColors.text }}>
                                {product.quantity || 1}
                            </Text>
                        </View>
                    </View>
                ))}
            </View>
        );
    };

    return (
        <Page size="A4" style={pdfStyles.page} wrap>
            {/* Top gradient bar */}
            <View style={{ position: 'absolute', top: 0, left: 0, width: '50%', height: 6, backgroundColor: pdfColors.accent }} />
            <View style={{ position: 'absolute', top: 0, left: '50%', width: '50%', height: 6, backgroundColor: pdfColors.primary }} />
            {/* Main Content */}
            <View>
                {/* Header */}
                <View style={{ marginBottom: 30 }}>
                    <View style={pdfStyles.logoRow}>
                        <Image src={brand.logoSrc} style={pdfStyles.logo} />
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6 }}>
                        <Text style={pdfStyles.sectionTitle}>
                            Infraestrutura &
                        </Text>
                        <Text style={[pdfStyles.sectionTitle, pdfStyles.sectionTitleAccent, { flexWrap: 'nowrap' }]}>
                            Hardware
                        </Text>
                    </View>
                    <View style={pdfStyles.titleUnderline} />
                </View>


                {/* Product Lists */}
                {renderProductList(hw, HARDWARE_GROUP_TITLES.hardware, pdfColors.primary)}
                {renderProductList(support, HARDWARE_GROUP_TITLES.support, pdfColors.accent)}
                {renderProductList(services, HARDWARE_GROUP_TITLES.services, pdfColors.emerald)}

            </View>

            {/* Fixed Footer */}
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
