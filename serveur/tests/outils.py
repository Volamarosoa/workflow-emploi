from datetime import timedelta

from emploi import base


def offre(**k):
    t = base.maintenant()
    return {"source": "Test", "url": "https://exemple.test/1", "titre": "Data Engineer", "entreprise": "Acme",
            "description": "Requirements\nSQL, Python, dbt, Airflow and Spark. You will build data pipelines and the data warehouse "
                           "for our team, with data quality in mind.\nNice to have\nBigQuery, Terraform",
            "lieu": "Worldwide", "eligible": "oui", "publiee_le": t - timedelta(days=1),
            "fin_annonce": t + timedelta(days=30), **k}
