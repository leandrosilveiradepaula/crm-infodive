import { getProducts, getManufacturers } from '@crm/back/api/products';
import { runWithNextContext } from '@/lib/next-request-adapter';
import ProductsClientPage from './client-page';

export default async function ProductsPage() {
    const [products, manufacturers] = await runWithNextContext(() =>
        Promise.all([
            getProducts(),
            getManufacturers(),
        ]),
    );

    return <ProductsClientPage initialProducts={products} manufacturers={manufacturers} />;
}
