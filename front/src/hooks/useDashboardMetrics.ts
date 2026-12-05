import {useMemo} from 'react';
import {calculateDashboardMetrics,type DashboardMetrics} from '../utils/analytics';
import type {Deal} from './useDeals';
export type {DashboardMetrics} from '../utils/analytics';
export const useDashboardMetrics=(deals:Deal[]):DashboardMetrics=>useMemo(()=>calculateDashboardMetrics(deals),[deals]);
