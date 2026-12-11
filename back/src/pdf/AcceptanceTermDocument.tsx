import React from 'react';
import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { ACCEPTANCE_CHECKLIST, type AcceptanceChecklistKey } from '../contracts/acceptance-term';
import { proposalDocumentPrimitives } from '../contracts/proposal-document-colors';

const styles = StyleSheet.create({
    page: { padding: 56, fontFamily: 'Helvetica', fontSize: 11, color: proposalDocumentPrimitives.slate700 },
    title: { fontSize: 22, textAlign: 'center' },
    generated: { fontSize: 10, textAlign: 'center', marginTop: 4, paddingBottom: 12, borderBottomWidth: 1 },
    heading: { fontSize: 12, fontFamily: 'Helvetica-Bold', marginTop: 20, marginBottom: 8 },
    line: { marginBottom: 4 },
    row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 2 },
    tableHeader: { flexDirection: 'row', justifyContent: 'space-between', fontFamily: 'Helvetica-Bold', borderBottomWidth: 1, paddingBottom: 3 },
    itemName: { flex: 1, paddingRight: 12 },
    signatures: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 70 },
    signature: { width: 200, borderTopWidth: 1, paddingTop: 4, fontSize: 10 },
    signer: { fontSize: 8, color: proposalDocumentPrimitives.slate500, marginTop: 3 },
});

export interface AcceptanceTermDocumentProps {
    dealTitle: string;
    customerName: string;
    items: Array<{ name: string; quantity: number }>;
    technicalLeadName: string;
    date: string;
    checklist: Record<AcceptanceChecklistKey, boolean>;
}

export function AcceptanceTermDocument({ dealTitle, customerName, items, technicalLeadName, date, checklist }: AcceptanceTermDocumentProps) {
    return (
        <Document>
            <Page size="A4" style={styles.page}>
                <Text style={styles.title}>Termo de Aceite de Entrega</Text>
                <Text style={styles.generated}>Gerado em: {date}</Text>

                <Text style={styles.heading}>Dados do Projeto:</Text>
                <Text style={styles.line}>Cliente: {customerName}</Text>
                <Text style={styles.line}>Projeto/Oportunidade: {dealTitle}</Text>
                <Text style={styles.line}>Data de Entrega: {date}</Text>

                <Text style={styles.heading}>Checklist de Entrega Técnica:</Text>
                {(Object.keys(ACCEPTANCE_CHECKLIST) as AcceptanceChecklistKey[]).map(key => (
                    <Text key={key} style={styles.line}>{checklist[key] ? '[OK]' : '[PENDENTE]'} {ACCEPTANCE_CHECKLIST[key]}</Text>
                ))}

                {items.length > 0 && (
                    <View>
                        <Text style={styles.heading}>Itens e Serviços Entregues:</Text>
                        <View style={styles.tableHeader}>
                            <Text>Item</Text>
                            <Text>Qtd</Text>
                        </View>
                        {items.map((item, index) => (
                            <View key={index} style={styles.row} wrap={false}>
                                <Text style={styles.itemName}>{item.name}</Text>
                                <Text>{item.quantity}</Text>
                            </View>
                        ))}
                    </View>
                )}

                <View wrap={false}>
                    <Text style={styles.heading}> </Text>
                    <Text style={styles.line}>Declaramos para os devidos fins que os itens e serviços relacionados a este projeto foram entregues e configurados conforme as especificações técnicas acordadas.</Text>
                    <Text style={styles.line}>Ao assinar este documento, o cliente confirma o recebimento e o aceite técnico da solução.</Text>
                    <View style={styles.signatures}>
                        <View style={styles.signature}>
                            <Text>Assinatura do Cliente</Text>
                            <Text style={styles.signer}>{customerName}</Text>
                        </View>
                        <View style={styles.signature}>
                            <Text>Assinatura do Responsável Técnico</Text>
                            <Text style={styles.signer}>{technicalLeadName}</Text>
                        </View>
                    </View>
                </View>
            </Page>
        </Document>
    );
}
