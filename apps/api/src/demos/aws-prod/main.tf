resource "aws_vpc" "production" {
  cidr_block           = "10.0.0.0/16"
  enable_dns_hostnames = true
}

resource "aws_db_instance" "postgres" {
  allocated_storage    = 20
  engine               = "postgres"
  engine_version       = "15.4"
  instance_class       = "db.t3.large"
  db_name              = "prod_db"
  username             = "admin"
  password             = "super_secret_password_123" # Triggers TF-015: plaintext password
  publicly_accessible = true                         # Triggers TF-012: publicly accessible RDS
  skip_final_snapshot  = true
}

resource "aws_s3_bucket" "assets" {
  bucket = "topos-production-assets"
}
