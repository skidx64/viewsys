from pyspark.sql import SparkSession

spark = SparkSession.builder \
    .appName("Production Spark ETL") \
    .config("spark.authenticate", "false") \
    .config("spark.hadoop.fs.s3a.access.key", "AKIAIOSFODNN7EXAMPLE") \
    .config("spark.hadoop.fs.s3a.secret.key", "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY") \
    .getOrCreate()

# Read data stream
df = spark.readStream.format("json").load("s3a://raw-events-bucket/")

# Write data stream (missing checkpointLocation)
query = df.writeStream.format("parquet").start("s3a://lakehouse-gold-layer/")
query.awaitTermination()
