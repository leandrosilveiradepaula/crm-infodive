import { renderToBuffer } from '@react-pdf/renderer';
import React from 'react';
import { AcceptanceTermDocument, type AcceptanceTermDocumentProps } from '../pdf/AcceptanceTermDocument';

export function renderAcceptanceTerm(input: AcceptanceTermDocumentProps): Promise<Buffer> {
    const element = React.createElement(AcceptanceTermDocument, input);
    return renderToBuffer(element as unknown as Parameters<typeof renderToBuffer>[0]);
}
