// Frozen Hub read inventory classification; metadata only. Source: v1-hub-read-contract.json section 6.
const catalog = [
  {
    "read_id": "R-PRODUCT",
    "source_class": "PINNED_PRODUCT_METADATA",
    "disposition": "PRODUCT_METADATA_ONLY"
  },
  {
    "read_id": "R-FRAMEWORK",
    "source_class": "PINNED_EXTERNAL_REFERENCE",
    "disposition": "BOUNDED_REFERENCE_METADATA_ONLY"
  },
  {
    "read_id": "R-SESSION",
    "source_class": "PRINCIPAL_BOUND_AUTHORIZED",
    "disposition": "IDENTITY_INPUT_ONLY"
  },
  {
    "read_id": "R-IDENTITY",
    "source_class": "PRIVILEGED_APP_FILTERED",
    "disposition": "NO"
  },
  {
    "read_id": "R-RELATIONSHIP",
    "source_class": "PRIVILEGED_APP_FILTERED",
    "disposition": "NO"
  },
  {
    "read_id": "R-PROFILE",
    "source_class": "PRIVILEGED_APP_FILTERED",
    "disposition": "NO"
  },
  {
    "read_id": "R-RECONCILIATION",
    "source_class": "PRIVILEGED_APP_FILTERED",
    "disposition": "NO"
  },
  {
    "read_id": "R-EVIDENCE",
    "source_class": "PRIVILEGED_APP_FILTERED",
    "disposition": "NO"
  },
  {
    "read_id": "R-TECHNICAL",
    "source_class": "PRIVILEGED_APP_FILTERED",
    "disposition": "NO"
  },
  {
    "read_id": "R-LOOKUP",
    "source_class": "PRIVILEGED_APP_FILTERED",
    "disposition": "NO"
  },
  {
    "read_id": "R-EXECUTION",
    "source_class": "PRIVILEGED_APP_FILTERED",
    "disposition": "NO"
  },
  {
    "read_id": "R-M16-PASSPORT",
    "source_class": "PRINCIPAL_BOUND_PROJECTION",
    "disposition": "CONDITIONAL_COMPONENT_ONLY"
  },
  {
    "read_id": "R-M16-CONFLICT",
    "source_class": "PRINCIPAL_BOUND_PROJECTION",
    "disposition": "CONDITIONAL_COMPONENT_ONLY"
  },
  {
    "read_id": "R-M16-POLICY",
    "source_class": "PRINCIPAL_BOUND_PROJECTION",
    "disposition": "NO_TENANT_AS_OF_USE"
  },
  {
    "read_id": "R-M17-RISK",
    "source_class": "PRINCIPAL_BOUND_AUTHORIZED",
    "disposition": "CONDITIONAL_COMPONENT_ONLY"
  },
  {
    "read_id": "R-M17-ASSESSMENT-V1",
    "source_class": "PRINCIPAL_BOUND_AUTHORIZED",
    "disposition": "CONDITIONAL_COMPONENT_ONLY"
  },
  {
    "read_id": "R-M17-ASSESSMENT-V2",
    "source_class": "PRINCIPAL_BOUND_AUTHORIZED",
    "disposition": "CONDITIONAL_COMPONENT_ONLY"
  },
  {
    "read_id": "R-M17-TREATMENT",
    "source_class": "PRINCIPAL_BOUND_AUTHORIZED",
    "disposition": "CONDITIONAL_COMPONENT_ONLY"
  },
  {
    "read_id": "R-M17-ACCEPTANCE",
    "source_class": "PRINCIPAL_BOUND_AUTHORIZED",
    "disposition": "CONDITIONAL_COMPONENT_ONLY"
  },
  {
    "read_id": "R-M17-LIFECYCLE",
    "source_class": "PRINCIPAL_BOUND_PROJECTION",
    "disposition": "CONDITIONAL_COMPONENT_ONLY"
  },
  {
    "read_id": "R-M17-OVERLAY",
    "source_class": "PRINCIPAL_BOUND_PROJECTION",
    "disposition": "CONDITIONAL_COMPONENT_ONLY"
  },
  {
    "read_id": "R-M17-SIGNALS",
    "source_class": "PRINCIPAL_BOUND_PROJECTION",
    "disposition": "NO_TENANT_AS_OF_USE"
  },
  {
    "read_id": "R-M17-HYPOTHESES",
    "source_class": "PRINCIPAL_BOUND_PROJECTION",
    "disposition": "NO_TENANT_AS_OF_USE"
  },
  {
    "read_id": "R-PASSPORT-ADAPTERS",
    "source_class": "PRINCIPAL_BOUND_PROJECTION",
    "disposition": "NO_CROSS_SOURCE_ASSURANCE_AS_IS"
  },
  {
    "read_id": "R-PASSPORT-COMPOSITE",
    "source_class": "PRIVILEGED_APP_FILTERED",
    "disposition": "NO"
  },
  {
    "read_id": "R-INTERNAL-RESOLVERS",
    "source_class": "NO_READ_SURFACE",
    "disposition": "INTERNAL_ONLY_BEHIND_AUTHORIZED_COMPOSITION"
  },
  {
    "read_id": "R-AUDIT",
    "source_class": "UNSAFE_FOR_V1",
    "disposition": "NO"
  },
  {
    "read_id": "R-LEGACY",
    "source_class": "UNSAFE_FOR_V1",
    "disposition": "NO"
  },
  {
    "read_id": "R-TENANT-SCOPE",
    "source_class": "NO_READ_SURFACE",
    "disposition": "NO"
  },
  {
    "read_id": "R-TENANT-MAPPING",
    "source_class": "NO_READ_SURFACE",
    "disposition": "NO"
  },
  {
    "read_id": "R-TENANT-LINEAGE",
    "source_class": "NO_READ_SURFACE",
    "disposition": "NO"
  },
  {
    "read_id": "R-TENANT-REGISTRY",
    "source_class": "NO_READ_SURFACE",
    "disposition": "NO"
  },
  {
    "read_id": "R-TENANT-GAPS",
    "source_class": "NO_READ_SURFACE",
    "disposition": "NO"
  },
  {
    "read_id": "R-TENANT-KPI",
    "source_class": "NO_READ_SURFACE",
    "disposition": "NO"
  },
  {
    "read_id": "R-REVIEW",
    "source_class": "NO_READ_SURFACE",
    "disposition": "NO"
  },
  {
    "read_id": "R-EXTERNAL-ARTIFACT",
    "source_class": "NO_READ_SURFACE",
    "disposition": "NO"
  },
  {
    "read_id": "R-ATOMIC",
    "source_class": "NO_READ_SURFACE",
    "disposition": "NO"
  },
  {
    "read_id": "R-AWARDS",
    "source_class": "PINNED_PRODUCT_METADATA",
    "disposition": "PRODUCT_METADATA_ONLY"
  },
  {
    "read_id": "R-RUNTIME-EXACT",
    "source_class": "UNSAFE_FOR_V1",
    "disposition": "NO"
  },
  {
    "read_id": "R-CROSS-SIGNAL",
    "source_class": "PRIVILEGED_APP_FILTERED",
    "disposition": "NO"
  }
] as const;
export const HUB_READ_CATALOG = Object.freeze(catalog.map(row => Object.freeze(row)));
