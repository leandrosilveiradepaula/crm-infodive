import React from 'react';
import { Document, Page, Text, View, StyleSheet } from '@react-pdf/renderer';
import type { Contract } from '../../types/contract';
import { proposalDocumentPrimitives } from '../../design-system/proposal-document-colors';

const styles=StyleSheet.create({
    page:{padding:48,fontFamily:'Helvetica',fontSize:11,lineHeight:1.55,color:proposalDocumentPrimitives.trueBlack},
    title:{fontSize:19,fontFamily:'Helvetica-Bold',marginBottom:10},
    metadata:{fontSize:10,marginBottom:16},
    body:{marginBottom:20},
    receipt:{borderTopWidth:1,paddingTop:12,marginTop:14,fontSize:9},
    footer:{position:'absolute',bottom:22,left:48,right:48,textAlign:'right',fontSize:9}
});

export function ContractPdfDocument({contract}:{contract:Contract}) {
    const acceptance=contract.acceptance;
    const status=contract.status==='signed'?(acceptance?.matchesDocument?'Aceite interno registrado':'Assinado (histórico sem comprovante)')
        :{draft:'Rascunho',sent:'Enviado',viewed:'Visualizado',declined:'Declinado'}[contract.status];
    return <Document title={contract.title}>
        <Page size="A4" style={styles.page} wrap>
            <Text style={styles.title}>{contract.title}</Text>
            <Text style={styles.metadata}>{contract.company}{'\n'}Valor: {new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(contract.value)}{'\n'}{status}</Text>
            <Text style={styles.body}>{contract.content_json?.text}</Text>
            {acceptance?.matchesDocument&&<View style={styles.receipt} wrap={false}>
                <Text>Comprovante de aceite interno</Text>
                <Text>Registrado por: {acceptance.actorName}</Text>
                <Text>Data: {acceptance.acceptedAt}</Text>
                <Text>Hash SHA-256: {acceptance.documentHash}</Text>
                <Text>Registro interno do CRM. Não comprova assinatura do cliente nem representa certificado digital qualificado.</Text>
            </View>}
            <Text style={styles.footer} fixed render={({pageNumber,totalPages})=>pageNumber+' / '+totalPages}/>
        </Page>
    </Document>;
}
