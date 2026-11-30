-- Read-only aggregate review. No customer records, IDs, names, document data,
-- or corrective DDL/DML. Nonzero results require a separate reviewed repair.
WITH checks AS (
 SELECT 'account_duplicate_normalized_cnpj' AS check_id,count(*)::bigint AS occurrences FROM (
  SELECT organization_id,regexp_replace(cnpj,'[^0-9]','','g') AS normalized FROM public.accounts WHERE nullif(regexp_replace(coalesce(cnpj,''),'[^0-9]','','g'),'') IS NOT NULL GROUP BY 1,2 HAVING count(*)>1
 ) a
 UNION ALL SELECT 'deal_without_tenant',count(*) FROM public.deals WHERE organization_id IS NULL
 UNION ALL SELECT 'deal_account_missing_or_other_tenant',count(*) FROM public.deals d LEFT JOIN public.accounts a ON a.id=d.account_id WHERE d.account_id IS NOT NULL AND (a.id IS NULL OR a.organization_id IS DISTINCT FROM d.organization_id)
 UNION ALL SELECT 'deal_owner_missing_or_other_tenant',count(*) FROM public.deals d LEFT JOIN public.profiles p ON p.id=d.owner_id WHERE d.owner_id IS NOT NULL AND (p.id IS NULL OR p.organization_id IS DISTINCT FROM d.organization_id)
 UNION ALL SELECT 'open_deal_owner_inactive_or_unassigned',count(*) FROM public.deals d LEFT JOIN public.profiles p ON p.id=d.owner_id WHERE d.stage NOT IN ('won','lost') AND (p.id IS NULL OR p.status IS DISTINCT FROM 'active')
 UNION ALL SELECT 'product_without_valid_scoped_deal',count(*) FROM public.deal_products dp LEFT JOIN public.deals d ON d.id=dp.deal_id WHERE d.id IS NULL OR dp.organization_id IS NULL OR dp.organization_id IS DISTINCT FROM d.organization_id
 UNION ALL SELECT 'product_parent_missing_or_other_deal',count(*) FROM public.deal_products dp LEFT JOIN public.deal_products pp ON pp.id=dp.parent_id WHERE dp.parent_id IS NOT NULL AND (pp.id IS NULL OR pp.deal_id IS DISTINCT FROM dp.deal_id OR pp.organization_id IS DISTINCT FROM dp.organization_id)
 UNION ALL SELECT 'present_in_usd_without_valid_rate',count(*) FROM public.deal_products WHERE present_in_usd IS TRUE AND (exchange_rate IS NULL OR exchange_rate<=0 OR exchange_rate::text IN ('NaN','Infinity','-Infinity'))
 UNION ALL SELECT 'order_without_valid_scoped_deal',count(*) FROM public.sales_orders o LEFT JOIN public.deals d ON d.id=o.deal_id WHERE d.id IS NULL OR o.organization_id IS NULL OR o.organization_id IS DISTINCT FROM d.organization_id
 UNION ALL SELECT 'order_items_without_valid_scoped_order',count(*) FROM public.sales_order_items i LEFT JOIN public.sales_orders o ON o.id=i.sales_order_id WHERE o.id IS NULL OR i.organization_id IS NULL OR i.organization_id IS DISTINCT FROM o.organization_id
 UNION ALL SELECT 'installments_without_valid_scoped_order',count(*) FROM public.sales_order_installments i LEFT JOIN public.sales_orders o ON o.id=i.sales_order_id WHERE o.id IS NULL OR i.organization_id IS NULL OR i.organization_id IS DISTINCT FROM o.organization_id
 UNION ALL SELECT 'commission_paid_missing_final_amount',count(*) FROM public.deals WHERE commission_status='paid' AND commission_value_final IS NULL
 UNION ALL SELECT 'proposal_without_tenant',count(*) FROM public.proposals WHERE organization_id IS NULL
 UNION ALL SELECT 'proposal_deal_missing_or_other_tenant',count(*) FROM public.proposals p LEFT JOIN public.deals d ON d.id=p.deal_id WHERE p.deal_id IS NOT NULL AND (d.id IS NULL OR d.organization_id IS DISTINCT FROM p.organization_id)
 UNION ALL SELECT 'proposal_number_duplicate_groups',count(*) FROM (SELECT organization_id,number FROM public.proposals WHERE nullif(btrim(number),'') IS NOT NULL GROUP BY 1,2 HAVING count(*)>1) s
 UNION ALL SELECT 'proposal_version_duplicate_groups',count(*) FROM (SELECT organization_id,deal_id,version FROM public.proposals WHERE deal_id IS NOT NULL AND version IS NOT NULL GROUP BY 1,2,3 HAVING count(*)>1) s
 UNION ALL SELECT 'issued_proposal_missing_public_token',count(*) FROM public.proposals WHERE status IN ('sent','viewed','signed','rejected') AND nullif(btrim(public_token),'') IS NULL
 UNION ALL SELECT 'signed_proposal_without_timestamp',count(*) FROM public.proposals WHERE status='signed' AND signed_at IS NULL
 UNION ALL SELECT 'signature_multiple_rows_groups',count(*) FROM (SELECT proposal_id FROM public.proposal_signatures GROUP BY proposal_id HAVING count(*)>1) s
 UNION ALL SELECT 'signature_missing_parent_or_signed_status',count(*) FROM public.proposal_signatures s LEFT JOIN public.proposals p ON p.id=s.proposal_id WHERE p.id IS NULL OR p.status IS DISTINCT FROM 'signed'
 UNION ALL SELECT 'signature_valid_missing_hash',count(*) FROM public.proposal_signatures WHERE is_valid IS TRUE AND nullif(btrim(certificate_hash),'') IS NULL
 UNION ALL SELECT 'issued_proposal_unknown_status',count(*) FROM public.proposals WHERE status IS NULL OR status NOT IN ('draft','sent','viewed','signed','rejected')
 UNION ALL SELECT 'document_deal_missing_or_other_tenant',count(*) FROM public.documents doc LEFT JOIN public.deals d ON d.id=doc.entity_id WHERE doc.entity_type='deal' AND (d.id IS NULL OR doc.organization_id IS NULL OR d.organization_id IS DISTINCT FROM doc.organization_id)
 UNION ALL SELECT 'contact_missing_or_other_tenant_account',count(*) FROM public.account_contacts c LEFT JOIN public.accounts a ON a.id=c.account_id WHERE c.account_id IS NOT NULL AND (a.id IS NULL OR a.organization_id IS DISTINCT FROM c.organization_id)
)
SELECT jsonb_build_object('scope','aggregate_only','checked_at',now(),'checks',jsonb_object_agg(check_id,occurrences),'nonzero_checks',count(*) FILTER(WHERE occurrences>0),'checks_count',count(*)) AS release_data_review FROM checks;
