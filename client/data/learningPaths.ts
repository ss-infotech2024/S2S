/**
 * Featured learning paths shown in the "Industry-ready learning paths" section
 * on the home page (components/site/TopCourses.tsx).
 *
 * Content only describes what is taught. Durations, fees and batch dates are
 * intentionally not listed here — learners are pointed to a counsellor for those.
 */

export type LearningPathId = "servicenow" | "n8n" | "databricks";

export interface CurriculumModule {
  title: string;
  topics: string[];
}

export interface CareerRole {
  title: string;
  description: string;
}

export interface LearningPath {
  id: LearningPathId;
  name: string;
  tagline: string;
  /** One or two sentences for the card */
  intro: string;
  /** Longer overview for the details panel */
  overview: string;
  /** Four headline skills shown on the card */
  keySkills: string[];
  curriculum: CurriculumModule[];
  projects: string[];
  useCases: string[];
  roles: CareerRole[];
  /** Matching course page in data/courses.ts, if one exists */
  courseId?: string;
  theme: {
    /** Gradient used for the card banner, border glow and accents */
    gradient: string;
    /** Soft tint for chips and icon backgrounds */
    soft: string;
    /** Accent text colour */
    text: string;
    /** rgba() used for the cursor spotlight */
    glow: string;
  };
}

export const learningPaths: LearningPath[] = [
  {
    id: "servicenow",
    name: "ServiceNow",
    tagline: "IT Service Management & platform development",
    intro: "Learn how enterprises run IT support on ServiceNow — from ITSM processes to scripting and workflow automation.",
    overview:
      "ServiceNow is a cloud platform that organisations use to manage IT services, requests and workflows. This path starts with ITSM practices — how incidents, problems, changes and requests are handled — and moves into configuring and extending the platform with tables, forms, scripts and Flow Designer, so you can both administer and build on it.",
    keySkills: ["ITSM processes", "Business Rules & Client Scripts", "Flow Designer", "Service Catalog"],
    curriculum: [
      {
        title: "ServiceNow & ITSM foundations",
        topics: [
          "Introduction to ServiceNow and the Now Platform",
          "IT Service Management (ITSM) concepts and ITIL-aligned practices",
          "Navigating the platform: application navigator, modules and lists",
          "Users, groups and roles",
        ],
      },
      {
        title: "Core ITSM processes",
        topics: [
          "Incident Management — logging, categorising, assigning and resolving",
          "Problem Management — root-cause analysis and known errors",
          "Change Management — normal, standard and emergency changes, approvals",
          "Request Management and fulfilment",
          "Service Catalog — catalog items, variables and record producers",
        ],
      },
      {
        title: "Platform fundamentals",
        topics: [
          "Tables, fields and the data dictionary",
          "Forms, lists and views",
          "Reference fields and table relationships",
          "Access controls and update sets (basics)",
        ],
      },
      {
        title: "Configuration & scripting",
        topics: [
          "Business Rules — before, after, async and display rules",
          "Client Scripts — onLoad, onChange and onSubmit",
          "UI Policies and when to use them over Client Scripts",
          "GlideRecord and server-side scripting basics",
        ],
      },
      {
        title: "Workflow automation",
        topics: [
          "Flow Designer — triggers, actions and subflows",
          "Approval workflows and task automation",
          "Notifications and SLA basics",
        ],
      },
      {
        title: "Application development fundamentals",
        topics: [
          "Scoped applications",
          "Building a custom app with its own tables, forms and modules",
          "Testing, packaging and moving changes between instances",
        ],
      },
    ],
    projects: [
      "Incident lifecycle with auto-assignment rules and SLA notifications",
      "Service Catalog item (e.g. laptop request) with a manager approval flow",
      "Change request workflow with risk-based approvals",
      "Custom scoped application with its own tables, forms and business logic",
    ],
    useCases: [
      "Routing incidents to the right support group automatically based on category",
      "An employee onboarding request that creates tasks for HR, IT and facilities",
      "Change approvals that route differently depending on risk and impact",
    ],
    roles: [
      { title: "ServiceNow Developer", description: "Builds and customises applications, scripts and flows on the platform." },
      { title: "ServiceNow Administrator", description: "Configures users, forms, lists, the service catalog and platform settings." },
      { title: "ITSM Consultant", description: "Maps an organisation's support processes onto ITSM practices in ServiceNow." },
    ],
    theme: {
      gradient: "from-emerald-500 via-teal-500 to-cyan-600",
      soft: "bg-emerald-50 text-emerald-800 border-emerald-100",
      text: "text-emerald-700",
      glow: "rgba(16,185,129,0.14)",
    },
  },
  {
    id: "n8n",
    name: "n8n",
    tagline: "Workflow automation & AI-powered integrations",
    intro: "Automate real business processes by connecting apps, APIs and AI models in visual n8n workflows.",
    overview:
      "n8n is a workflow automation tool for connecting applications and APIs without writing a full application. This path covers how workflows, nodes and triggers work, how to call APIs and reshape JSON data, and how to build reliable automations — including AI-powered workflows and agents — that handle errors gracefully.",
    keySkills: ["Webhooks & API integrations", "JSON & data transformation", "AI agents & workflows", "Error handling"],
    curriculum: [
      {
        title: "Automation foundations",
        topics: [
          "Introduction to workflow automation and where it fits in a business",
          "Understanding nodes, workflows and executions",
          "How data (items) flows between nodes",
          "Managing credentials securely",
        ],
      },
      {
        title: "Triggers & scheduling",
        topics: [
          "Manual and Schedule (cron) triggers",
          "Webhooks — receiving data from other systems",
          "App event triggers",
        ],
      },
      {
        title: "APIs & data handling",
        topics: [
          "REST API basics: methods, headers, authentication",
          "HTTP Request node — auth, query parameters and pagination",
          "JSON handling and n8n expressions",
          "Data transformation — editing fields, merging, splitting and aggregating",
          "Code node for custom transformations",
        ],
      },
      {
        title: "Logic & flow control",
        topics: [
          "Conditional workflows with IF and Switch nodes",
          "Looping and processing items in batches",
          "Sub-workflows for reusable logic",
        ],
      },
      {
        title: "Connecting applications",
        topics: [
          "Email automation (Gmail / SMTP)",
          "Google Sheets automation",
          "CRM automation — creating and updating leads and contacts",
          "Notifications to chat tools such as Slack or Telegram",
        ],
      },
      {
        title: "AI-powered workflows",
        topics: [
          "Calling LLMs from a workflow — summarising, classifying, extracting",
          "AI Agent node with tools and memory",
          "Building a chatbot workflow",
        ],
      },
      {
        title: "Reliability & deployment",
        topics: [
          "Error handling — error workflows, retries and fallbacks",
          "Logging and monitoring executions",
          "Self-hosting and deployment basics",
        ],
      },
    ],
    projects: [
      "Automated email workflow",
      "Lead management automation",
      "Google Sheets automation",
      "AI-powered chatbot workflow",
      "API-based data integration",
      "Automated notifications",
    ],
    useCases: [
      "Website enquiries that land in a CRM, get tagged by AI and trigger a follow-up email",
      "A daily report pulled from an API, cleaned up and written to Google Sheets",
      "Instant team alerts when an order, payment or form submission arrives",
    ],
    roles: [
      { title: "Automation Developer", description: "Designs and builds automated workflows that replace manual, repetitive work." },
      { title: "Workflow Automation Specialist", description: "Analyses business processes and turns them into reliable automations." },
      { title: "Integration Developer", description: "Connects applications and APIs so data moves between systems correctly." },
    ],
    theme: {
      gradient: "from-rose-500 via-pink-500 to-orange-400",
      soft: "bg-rose-50 text-rose-800 border-rose-100",
      text: "text-rose-600",
      glow: "rgba(244,63,94,0.13)",
    },
  },
  {
    id: "databricks",
    name: "Databricks",
    tagline: "Data engineering on the Lakehouse",
    intro: "Process and analyse large datasets with Apache Spark, PySpark, SQL and Delta Lake on the Databricks Lakehouse.",
    overview:
      "Databricks is a data and AI platform built on Apache Spark. This path teaches Lakehouse architecture and Spark fundamentals, then moves into PySpark and SQL for transforming data, Delta Lake for reliable tables, and building ETL/ELT pipelines with notebook workflows — finishing with analytics and an introduction to machine learning on the platform.",
    keySkills: ["PySpark & DataFrames", "Delta Lake", "ETL / ELT pipelines", "SQL on Databricks"],
    curriculum: [
      {
        title: "Platform & Lakehouse",
        topics: [
          "Introduction to Databricks: workspace, compute and notebooks",
          "Lakehouse architecture — combining data lakes and warehouses",
          "Medallion architecture: bronze, silver and gold layers",
        ],
      },
      {
        title: "Apache Spark fundamentals",
        topics: [
          "Spark architecture — driver, executors and partitions",
          "Transformations vs actions and lazy evaluation",
          "Data engineering fundamentals",
        ],
      },
      {
        title: "PySpark & DataFrames",
        topics: [
          "DataFrame API — reading and writing CSV, JSON and Parquet",
          "Selecting, filtering, joining and aggregating",
          "Window functions and data transformation patterns",
          "Structured data processing with PySpark",
        ],
      },
      {
        title: "SQL on Databricks",
        topics: ["Spark SQL and Databricks SQL", "Tables, views and querying Delta tables", "Analytical queries and dashboards"],
      },
      {
        title: "Delta Lake",
        topics: [
          "ACID transactions on the data lake",
          "Schema enforcement and evolution",
          "MERGE (upserts) and time travel",
          "Table optimisation basics",
        ],
      },
      {
        title: "Pipelines & workflows",
        topics: [
          "ETL vs ELT and when to use each",
          "Building multi-step data pipelines",
          "Notebook workflows and scheduled jobs",
          "Incremental data loading",
        ],
      },
      {
        title: "Data quality & analytics",
        topics: [
          "Data quality fundamentals — validation, nulls and duplicates",
          "Data analytics workflows",
          "Machine learning fundamentals on the platform (MLlib, MLflow intro)",
        ],
      },
    ],
    projects: [
      "Data transformation pipeline",
      "ETL pipeline",
      "Large dataset processing",
      "Data analytics workflow",
      "Structured data processing using PySpark",
    ],
    useCases: [
      "Cleaning raw sales data into reporting-ready gold tables",
      "Upserting daily changes into a Delta table without rewriting it",
      "Scheduling a pipeline that refreshes an analytics dashboard every morning",
    ],
    roles: [
      { title: "Data Engineer", description: "Builds and maintains the pipelines that move and transform data at scale." },
      { title: "Analytics Engineer", description: "Models clean, reliable datasets that analysts and dashboards depend on." },
      { title: "Databricks Developer", description: "Develops Spark jobs, notebooks and Delta Lake solutions on Databricks." },
    ],
    courseId: "databricks",
    theme: {
      gradient: "from-sky-500 via-blue-600 to-indigo-600",
      soft: "bg-sky-50 text-sky-800 border-sky-100",
      text: "text-blue-700",
      glow: "rgba(37,99,235,0.13)",
    },
  },
];
