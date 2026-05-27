from airflow import DAG
from airflow.operators.bash import BashOperator
from airflow.operators.python import PythonOperator
from datetime import datetime

default_args = {
    'owner': 'data-platform',
    'start_date': datetime(2026, 1, 1),
}

with DAG(
    dag_id='user_orders_etl',
    default_args=default_args,
    schedule_interval='@hourly',
) as dag:

    extract_users = BashOperator(
        task_id='extract_users_from_api',
        bash_command='curl -s http://api.internal/users.json > /tmp/users.json',
    )

    extract_orders = BashOperator(
        task_id='extract_orders_from_s3',
        bash_command='aws s3 cp s3://raw-bucket/orders.csv /tmp/orders.csv',
    )

    transform_data = PythonOperator(
        task_id='transform_and_load_analytics',
        python_callable=lambda: print("Transforming orders..."),
    )

    extract_users >> transform_data
    extract_orders >> transform_data
