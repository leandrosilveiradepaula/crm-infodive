import {
    updateUserTheme,
    updateOrgTheme,
    getUserTheme,
    getOrganizationTheme,
} from '../services/ThemeService';
import { createDomainRpcHandler } from './rpc-handler';

export {
    updateUserTheme,
    updateOrgTheme,
    getUserTheme,
    getOrganizationTheme,
};

export const handleThemeApi = createDomainRpcHandler('theme', {
    updateUserTheme,
    updateOrgTheme,
    getUserTheme,
    getOrganizationTheme,
});
