local boardKey, cooldownKey, ipKey, logKey, humanKey, timesKey, changesKey = unpack(KEYS)
local offset, color, cooldownMs, ipMax, x, y, userId, channel, logMax, requireHuman = unpack(ARGV)

if requireHuman == '1' and redis.call('EXISTS', humanKey) == 0 then return {0, 0, 'unverified'} end

local remaining = redis.call('PTTL', cooldownKey)
if remaining > 0 then return {0, remaining, 'cooldown'} end

local ipCount = tonumber(redis.call('GET', ipKey) or '0')
if ipCount >= tonumber(ipMax) then return {0, redis.call('PTTL', ipKey), 'ip_limit'} end

redis.call('SET', cooldownKey, '1', 'PX', cooldownMs)
if redis.call('INCR', ipKey) == 1 then redis.call('PEXPIRE', ipKey, cooldownMs) end

redis.call('BITFIELD', boardKey, 'SET', 'u8', '#' .. offset, color)
redis.call('BITFIELD', timesKey, 'SET', 'u32', '#' .. offset, redis.call('TIME')[1])
redis.call('BITFIELD', changesKey, 'OVERFLOW', 'SAT', 'INCRBY', 'u16', '#' .. offset, 1)
redis.call('XADD', logKey, 'MAXLEN', '~', logMax, '*', 'x', x, 'y', y, 'c', color, 'u', userId)
redis.call('PUBLISH', channel, x .. ',' .. y .. ',' .. color)
return {1, tonumber(cooldownMs), 'ok'}
