'use server';
import {requireSessionContext} from '@/lib/auth-server';
import {DashboardService} from '../../../services/DashboardService';
export async function getDealsForReports(){
    const {userId,organizationId}=await requireSessionContext();
    return DashboardService.getReportingDeals(userId,organizationId,true);
}
