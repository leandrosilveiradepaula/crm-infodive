import type { ReactNode } from 'react';
import { Fragment } from 'react';

/** The narrow list retains every desktop field while keeping record actions visible. */
export function DirectoryMobileDetails({ fields }: { fields: readonly (readonly [string, ReactNode])[] }) {
    return <dl data-slot="directory-mobile-details" className="ds-directory-mobile-details text-metadata-ui text-muted-foreground">
        {fields.map(([label, value]) => <Fragment key={label}>
            <dt>{label}</dt><dd>{value}</dd>
        </Fragment>)}
    </dl>;
}
