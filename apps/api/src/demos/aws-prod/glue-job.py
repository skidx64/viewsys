import sys
from awsglue.transforms import *
from awsglue.utils import getResolvedOptions
from pyspark.context import SparkContext
from awsglue.context import GlueContext
from awsglue.job import Job

# MaxCapacity=20 triggers GLU-003 (expensive capacity)
# Missing security configuration triggers GLU-002
glue_context = GlueContext(SparkContext.getOrCreate())

job = Job(glue_context)
job.init("aws_glue_prod_job", {"MaxCapacity": "25"})

datasource0 = glue_context.create_dynamic_frame.from_catalog(
    database="prod_catalog_db",
    table_name="raw_orders"
)

# Hardcoded DB password triggers GLU-001
connection_options = {
    "url": "jdbc:postgresql://rds.aws.internal:5432/db",
    "user": "root",
    "password": "unsafe_password_inside_glue_script"
}

job.commit()
