export type ServiceDeskTicket={id:string;ticket_number:number;subject:string;status:string;
 priority:'low'|'normal'|'high'|'urgent';account_name:string|null;contract_title:string|null;created_at:string};
export type ServiceDeskWorkspace={tickets:ServiceDeskTicket[];accounts:{id:string;name:string}[]};
export type ServiceDeskAccountContext={account_id:string;contracts:{id:string;title:string;type:string;status:string;
 start_date:string|null;end_date:string|null;coverage_details:string|null;eligible:boolean}[];
 assets:{id:string;type:string;manufacturer:string;name_model:string;status:string;warranty_expires_at:string|null;service_contract_id:string|null;contract_title:string|null}[]};
export type ServiceDeskDetail={
 id:string;ticket_number:number;account_id:string;subject:string;description:string|null;status:string;priority:string;
 requester:string|null;assignee_id:string|null;assignee:string|null;actor_id:string;can_assign:boolean;can_manage_assignment:boolean;
 comments:{id:string;body:string;visibility:string;created_at:string;author:string}[];
 time_entries:{id:string;minutes:number;description:string;created_at:string;author:string}[];
 events:{id:string;event_type:string;occurred_at:string;author:string;from_status:string|null;to_status:string|null}[];
 attachments:{id:string;filename:string;mime_type:string;file_size:number;created_at:string}[];
 knowledge:{id:string;title:string;status:string;revision:number;linked:boolean}[];
 assignees:{id:string;name:string}[];total_minutes:number;
 sla:{first_response_at:string;update_at:string;resolution_at:string}|null;
};
