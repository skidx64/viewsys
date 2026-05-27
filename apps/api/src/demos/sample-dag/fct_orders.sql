with users as (
    select * from {{ ref('stg_users') }}
)
select
    o.id as order_id,
    o.amount,
    u.email
from raw.orders o
join users u on o.user_id = u.user_id
