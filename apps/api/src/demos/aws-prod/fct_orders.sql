-- Fact Orders Model
with users as (
    select * from {{ ref('stg_users') }}
)
select
    o.order_id,
    o.order_date,
    u.name as user_name
from raw.orders o
left join users u on o.user_id = u.user_id
