"""Compétences reconnues dans les annonces, et leurs équivalents proches."""
import re

MOTIFS = {
    "SQL": r"sql|pl/?sql|t-sql", "Python": r"python|pyspark", "dbt": r"dbt", "Spark": r"(?:apache )?spark|pyspark",
    "Airflow": r"airflow", "Debezium / CDC": r"debezium|change data capture|cdc",
    "Modélisation dimensionnelle": r"dimensional model\w*|data model\w*|star schema|kimball|modelisation (?:des? )?donnees|scd2?",
    "ETL / ELT": r"etl|elt|data pipelines?|pipelines? de donnees", "Lakehouse / Data lake": r"lakehouse|data ?lakes?|medallion",
    "Qualité des données": r"data quality|great expectations|data validation|qualite des donnees",
    "StarRocks": r"starrocks", "Superset": r"superset", "PostgreSQL": r"postgres(?:ql)?", "MySQL": r"mysql",
    "SQL Server": r"sql server|mssql", "MongoDB": r"mongo(?:db)?", "Redis": r"redis", "Pandas": r"pandas",
    "Kubernetes": r"kubernetes|k8s", "Docker": r"docker|containeri[sz]ation", "Git": r"git|github|gitlab",
    "CI/CD": r"ci/?\s?cd|continuous integration|gitlab ci|github actions|jenkins", "ELK": r"elk|elasticsearch|kibana",
    "Agile": r"agile|scrum|kanban", "React": r"react(?:\.?js)?(?! native)", "React Native": r"react native",
    "Next.js": r"next\.?js", "TypeScript": r"typescript", "JavaScript": r"javascript",
    "Node.js": r"node(?:\.?js)?", "NestJS": r"nest\.?js", "Flask": r"flask", "Java": r"java",
    "Spring Boot": r"spring(?: boot)?", "C# / .NET": r"c#|\.net|asp\.net|dotnet",
    "API REST": r"rest(?:ful)? apis?|rest(?:ful)|apis? rest", "WebSocket": r"websockets?", "Tailwind CSS": r"tailwind(?: ?css)?",
    "Selenium": r"selenium", "Playwright": r"playwright", "Postman": r"postman",
    "Tests automatisés": r"test automation|automated test\w*|unit tests?|unit testing|regression test\w*|tests? automatises?|tests? unitaires?",
    "Tests manuels": r"manual test\w*|test cases?|test plans?|uat|cas de tests?|recette", "Jira": r"jira",
    "RPA": r"rpa|uipath", "Web scraping": r"(?:web )?scraping|web crawl\w*",
    # Absentes du profil : elles comptent comme des manques.
    "BigQuery": r"bigquery", "Snowflake": r"snowflake", "Redshift": r"redshift", "Databricks": r"databricks",
    "Synapse / Fabric": r"synapse|microsoft fabric", "Kafka": r"kafka", "Flink": r"flink", "Dagster": r"dagster",
    "Prefect": r"prefect", "Fivetran": r"fivetran", "Airbyte": r"airbyte", "Hadoop": r"hadoop|hive", "Iceberg": r"iceberg",
    "Power BI": r"power ?bi", "Tableau": r"tableau (?:software|desktop|server|dashboards?)|(?:looker|bi),? (?:and |or )?tableau|tableau,? (?:or |and )?(?:looker|power)",
    "Looker": r"looker", "Metabase": r"metabase", "AWS": r"aws|amazon web services", "GCP": r"gcp|google cloud", "Azure": r"azure",
    "Terraform": r"terraform", "Go": r"golang", "Rust": r"rust", "PHP": r"php|laravel|symfony", "Ruby": r"ruby|rails",
    "Kotlin": r"kotlin", "Swift": r"swift|swiftui", "Vue": r"vue(?:\.?js)?", "Angular": r"angular", "Svelte": r"svelte",
    "Django": r"django", "FastAPI": r"fastapi", "Express": r"express\.?js", "GraphQL": r"graphql", "Flutter": r"flutter",
    "WordPress": r"wordpress", "SAP": r"sap", "Salesforce": r"salesforce", "Cypress": r"cypress", "Appium": r"appium",
    "Cucumber": r"cucumber|gherkin", "JMeter / k6": r"jmeter|k6", "TestRail": r"testrail", "LLM": r"llms?|langchain|rag",
    "Machine learning": r"machine learning|pytorch|tensorflow", "Scala": r"scala", "C++": r"c\+\+",
    "Clickhouse": r"clickhouse", "Solidity / Web3": r"solidity|web3",
}
MOTIFS = {n: re.compile(rf"(?:{m})(?![\w+#])") for n, m in MOTIFS.items()}

# Une compétence absente vaut la moitié si le profil contient un outil du même usage.
PROCHES = {
    "BigQuery": "StarRocks", "Snowflake": "StarRocks", "Redshift": "StarRocks", "Clickhouse": "StarRocks",
    "Databricks": "Spark", "Dagster": "Airflow", "Prefect": "Airflow", "Power BI": "Superset", "Tableau": "Superset",
    "Looker": "Superset", "Metabase": "Superset", "Express": "NestJS", "FastAPI": "Flask", "Django": "Flask",
    "Cypress": "Playwright", "Hadoop": "Spark",
}


def _present(motif: re.Pattern, texte: str) -> bool:
    # Le début de mot est contrôlé ici et non dans le motif : c'est bien plus rapide.
    return any(m.start() == 0 or not (texte[m.start() - 1].isalnum() or texte[m.start() - 1] in "_+#")
               for m in motif.finditer(texte))


def reperer(texte: str, parmi=MOTIFS) -> set[str]:
    texte = texte.lower()
    return {n for n in parmi if _present(MOTIFS[n], texte)}
