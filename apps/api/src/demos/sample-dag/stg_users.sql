select
    id as user_id,
    email,
    signup_date
from {{ source('raw_data', 'users') }}
