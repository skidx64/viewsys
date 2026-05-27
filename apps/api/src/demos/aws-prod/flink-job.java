package com.topos.flink;

import org.apache.flink.streaming.api.environment.StreamExecutionEnvironment;
import org.apache.flink.runtime.state.memory.MemoryStateBackend;
import org.apache.flink.streaming.connectors.kafka.FlinkKafkaConsumer;

public class FlinkProductionEtlJob {
    public static void main(String[] args) throws Exception {
        // Stream Execution Environment
        final StreamExecutionEnvironment env = StreamExecutionEnvironment.getExecutionEnvironment();
        
        // MemoryStateBackend triggers FLK-001
        env.setStateBackend(new MemoryStateBackend());
        
        // Missing env.enableCheckpointing() triggers FLK-002
        
        // Hardcoded database password triggers FLK-003
        String password = "unsecure_static_flink_password";
        
        env.execute("Flink Production Stream Job");
    }
}
