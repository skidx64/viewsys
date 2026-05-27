-- Staging Users Model
select
    id as user_id,
    name,
    email
from {{ source('raw_data', 'users') }}
