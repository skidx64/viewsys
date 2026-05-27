from airflow import DAG
from airflow.operators.bash import BashOperator
from airflow.operators.python import PythonOperator
from datetime import datetime

default_args = {
    'owner': 'data-engineering',
    'start_date': datetime(2026, 1, 1),
}

with DAG(
    dag_id='prod_etl_pipeline',
    default_args=default_args,
    schedule_interval='@daily',
    catchup=False,
) as dag:

    # Extract task
    extract_task = BashOperator(
        task_id='extract_raw_data',
        bash_command='sudo curl -s http://raw-data-source/export.csv > /tmp/raw.csv', # Triggers AF-002: Sudo usage
    )

    # Transform task
    transform_task = PythonOperator(
        task_id='transform_load_data',
        python_callable=lambda: print("Transforming data..."),
        op_kwargs={'password': 'super_secret_db_password'}, # Triggers AF-001: Plaintext secret
    )

    # Define bitshift dependency
    extract_task >> transform_task
