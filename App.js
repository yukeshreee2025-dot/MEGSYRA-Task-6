import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  ScrollView, StyleSheet, Alert, Platform
} from 'react-native';

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Network from 'expo-network';
import * as Notifications from 'expo-notifications';

const API = 'https://jsonplaceholder.typicode.com/posts';

export default function App() {
  const [tasks, setTasks] = useState([]);
  const [queue, setQueue] = useState([]);
  const [online, setOnline] = useState(false);
  const [title, setTitle] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState([
    {
      sender: 'AI',
      text: 'Hello! I am your Internship Assistant. Ask me about tasks, progress or offline sync.'
    }
  ]);

  const syncLock = useRef(false);

  // Load saved data
  useEffect(() => {
    const load = async () => {
      try {
        const t = await AsyncStorage.getItem('tasks');
        const q = await AsyncStorage.getItem('queue');
        setTasks(t ? JSON.parse(t) : []);
        setQueue(q ? JSON.parse(q) : []);
      } catch {
        Alert.alert('Error', 'Unable to load saved data');
      } finally {
        setLoaded(true);
      }
    };
    load();
  }, []);

  // Monitor internet
  useEffect(() => {
    const check = async () => {
      try {
        const s = await Network.getNetworkStateAsync();
        setOnline(s.isConnected === true &&
          s.isInternetReachable !== false);
      } catch {
        setOnline(false);
      }
    };

    check();
    const sub = Network.addNetworkStateListener(s => {
      setOnline(s.isConnected === true &&
        s.isInternetReachable !== false);
    });

    return () => sub.remove();
  }, []);

  // Save data
  const save = async (data, pending) => {
    await AsyncStorage.multiSet([
      ['tasks', JSON.stringify(data)],
      ['queue', JSON.stringify(pending)]
    ]);
    setTasks(data);
    setQueue(pending);
  };

  // Add task
  const addTask = async () => {
    if (!title.trim()) {
      Alert.alert('Error', 'Enter a task name');
      return;
    }

    const task = {
      id: Date.now().toString(),
      title: title.trim(),
      completed: false
    };

    const pending = {
      id: Date.now().toString() + '_add',
      action: 'ADD',
      task
    };

    try {
      await save([...tasks, task], [...queue, pending]);
      setTitle('');
      Alert.alert('Success', 'Task saved locally');
    } catch {
      Alert.alert('Error', 'Could not save task');
    }
  };

  // Complete task
  const completeTask = async (id) => {
    const updated = tasks.map(t =>
      t.id === id ? { ...t, completed: !t.completed } : t
    );

    const changedTask = updated.find(t => t.id === id);

    const pending = {
      id: Date.now().toString() + '_update',
      action: 'UPDATE',
      task: changedTask
    };

    try {
      await save(updated, [...queue, pending]);
    } catch {
      Alert.alert('Error', 'Could not update task');
    }
  };

  // Notifications
  const notify = async () => {
    if (Platform.OS === 'web') {
      Alert.alert('MEGSYRA', 'Task reminder!');
      return;
    }

    try {
      const permission =
        await Notifications.requestPermissionsAsync();

      if (!permission.granted) {
        Alert.alert('Permission required', 'Allow notifications');
        return;
      }

      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'MEGSYRA Reminder',
          body: 'Remember to complete your tasks!'
        },
        trigger: { seconds: 2 }
      });

      Alert.alert('Success', 'Notification scheduled');
    } catch {
      Alert.alert('Error', 'Notification unavailable');
    }
  };

  // Synchronize data
  const sync = async (showMessage = true) => {
    if (!online || syncLock.current) {
      if (showMessage && !online) {
        Alert.alert('Offline', 'Connect to internet first');
      }
      return;
    }

    syncLock.current = true;
    setSyncing(true);

    try {
      const stored = await AsyncStorage.getItem('queue');
      const pending = stored ? JSON.parse(stored) : [];

      if (pending.length === 0) {
        if (showMessage) Alert.alert('Sync', 'No pending changes');
        return;
      }

      for (const item of pending) {
        const response = await fetch(API, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(item)
        });

        if (!response.ok) throw new Error('Upload failed');
      }

      const latest = await AsyncStorage.getItem('queue');
      const latestQueue = latest ? JSON.parse(latest) : [];
      const ids = new Set(pending.map(item => item.id));

      const remaining = latestQueue.filter(
        item => !ids.has(item.id)
      );

      await AsyncStorage.setItem('queue', JSON.stringify(remaining));
      setQueue(remaining);

      if (showMessage) {
        Alert.alert('Success', 'Changes synchronized');
      }
    } catch {
      if (showMessage) {
        Alert.alert('Sync Error', 'Changes saved for retry');
      }
    } finally {
      syncLock.current = false;
      setSyncing(false);
    }
  };

  // Auto sync
  useEffect(() => {
    if (loaded && online && queue.length > 0) {
      sync(false);
    }
  }, [loaded, online]);

  // Internship Assistant demo responses
  const getReply = (q) => {
    const msg = q.toLowerCase();

    if (msg.includes('progress') || msg.includes('status')) {
      const completed = tasks.filter(t => t.completed).length;
      return `You have ${tasks.length} tasks. ${completed} completed and ${tasks.length - completed} remaining.`;
    }

    if (msg.includes('add task')) {
      return 'Enter your task name in the task input box and tap Add Task. Your task will be saved locally.';
    }

    if (msg.includes('offline') || msg.includes('internet')) {
      return 'You can add and complete tasks offline. Pending changes will be synchronized when internet returns.';
    }

    if (msg.includes('sync')) {
      return `You have ${queue.length} pending changes. Connect to the internet and tap Sync Changes.`;
    }

    if (msg.includes('complete')) {
      return 'Tap any task in My Tasks to mark it completed or change it back to incomplete.';
    }

    if (msg.includes('internship') || msg.includes('project')) {
      return 'Break your internship work into small tasks. Complete them one by one and regularly check your progress.';
    }

    return 'I can help with task management, internship guidance, progress tracking and offline synchronization. Please ask a related question.';
  };

  // Send assistant message
  const sendMessage = () => {
    if (!question.trim()) return;

    const reply = getReply(question);

    setMessages(old => [
      ...old,
      { sender: 'You', text: question.trim() },
      { sender: 'AI', text: reply }
    ]);

    setQuestion('');
  };

  return (
    <ScrollView style={styles.container}>
      <Text style={styles.heading}>MEGSYRA</Text>
      <Text style={styles.subheading}>Intern Companion App</Text>

      <View style={styles.statusBox}>
        <Text style={styles.status}>
          Network: {online ? 'Online' : 'Offline'}
        </Text>
        <Text style={styles.status}>
          Pending Changes: {queue.length}
        </Text>
        <Text style={styles.status}>
          Sync Status: {syncing ? 'Syncing...' : 'Ready'}
        </Text>
      </View>

      <TextInput
        style={styles.input}
        placeholder="Enter task name"
        value={title}
        onChangeText={setTitle}
      />

      <TouchableOpacity style={styles.button} onPress={addTask}>
        <Text style={styles.white}>Add Task</Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.button} onPress={notify}>
        <Text style={styles.white}>Test Notification</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.button}
        onPress={() => sync(true)}
        disabled={syncing}
      >
        <Text style={styles.white}>
          {syncing ? 'Synchronizing...' : 'Sync Changes'}
        </Text>
      </TouchableOpacity>

      <Text style={styles.subheading}>My Tasks</Text>

      {tasks.length === 0 ? (
        <Text style={styles.empty}>No tasks added yet</Text>
      ) : (
        tasks.map(task => (
          <TouchableOpacity
            key={task.id}
            style={styles.task}
            onPress={() => completeTask(task.id)}
          >
            <Text style={task.completed ? styles.done : styles.taskText}>
              {task.completed ? '☑' : '☐'} {task.title}
            </Text>
          </TouchableOpacity>
        ))
      )}

      {/* AI Assistant */}
      <Text style={styles.subheading}>AI Internship Assistant</Text>

      <View style={styles.chatBox}>
        {messages.map((m, i) => (
          <View key={i} style={styles.message}>
            <Text style={styles.sender}>{m.sender}</Text>
            <Text style={styles.messageText}>{m.text}</Text>
          </View>
        ))}
      </View>

      <TextInput
        style={styles.input}
        placeholder="Ask your assistant..."
        value={question}
        onChangeText={setQuestion}
      />

      <TouchableOpacity style={styles.button} onPress={sendMessage}>
        <Text style={styles.white}>Send Message</Text>
      </TouchableOpacity>

    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 20,
    backgroundColor: '#F0F3FA'
  },
  heading: {
    fontSize: 27,
    fontWeight: 'bold',
    color: '#203E83',
    marginTop: 35
  },
  subheading: {
    fontSize: 20,
    fontWeight: 'bold',
    marginTop: 20,
    marginBottom: 10
  },
  statusBox: {
    backgroundColor: '#DCEAFE',
    padding: 12,
    borderRadius: 10,
    marginVertical: 12
  },
  status: {
    marginVertical: 4,
    color: '#15803D'
  },
  input: {
    backgroundColor: 'white',
    padding: 14,
    borderRadius: 8,
    marginVertical: 10
  },
  button: {
    backgroundColor: '#2563EB',
    padding: 14,
    borderRadius: 8,
    marginVertical: 6,
    alignItems: 'center'
  },
  white: {
    color: 'white',
    fontWeight: 'bold'
  },
  task: {
    backgroundColor: 'white',
    padding: 16,
    marginVertical: 6,
    borderRadius: 8
  },
  taskText: {
    color: '#222',
    fontSize: 16
  },
  done: {
    color: '#15803D',
    textDecorationLine: 'line-through',
    fontSize: 16
  },
  empty: {
    color: '#777',
    marginVertical: 10
  },
  chatBox: {
    backgroundColor: '#FFFFFF',
    padding: 12,
    borderRadius: 10
  },
  message: {
    backgroundColor: '#EAF1FF',
    padding: 12,
    borderRadius: 8,
    marginVertical: 5
  },
  sender: {
    fontWeight: 'bold',
    color: '#203E83',
    marginBottom: 4
  },
  messageText: {
    color: '#222',
    fontSize: 15
  }
});
