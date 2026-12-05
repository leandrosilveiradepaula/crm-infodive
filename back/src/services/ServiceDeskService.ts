export type {
    TicketPriority,
    KnowledgeStatus,
    KnowledgeVisibility,
    AttachmentRequest,
} from './service-desk/ServiceDeskShared';

export {
    getServiceDeskWorkspace,
    getServiceDeskAccountContext,
    getServiceDeskTicketDetail,
    acknowledgeServiceDeskEscalation,
    assignServiceDeskTicket,
    listServiceDeskTickets,
    listServiceDeskAccounts,
    listServiceDeskContracts,
    createServiceDeskTicket,
    transitionServiceDeskTicket,
    addServiceDeskComment,
    recordServiceDeskTime,
} from './service-desk/ServiceDeskTickets';

export {
    listServiceDeskKnowledge,
    createServiceDeskKnowledge,
    updateServiceDeskKnowledge,
    transitionServiceDeskKnowledge,
    linkServiceDeskKnowledge,
} from './service-desk/ServiceDeskKnowledge';

export {
    listServiceDeskAttachments,
    requestServiceDeskAttachmentUpload,
    completeServiceDeskAttachmentUpload,
    getServiceDeskAttachmentUrl,
} from './service-desk/ServiceDeskAttachments';
