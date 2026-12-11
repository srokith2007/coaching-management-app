import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer, DefaultTheme } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { initDatabase } from './src/database/db';
import HomeScreen from './src/screens/HomeScreen';
import StudentsScreen from './src/screens/StudentsScreen';
import TimetableScreen from './src/screens/TimetableScreen';
import FeesScreen from './src/screens/FeesScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import { colors } from './src/utils/theme';
import ExamsScreen from './src/screens/ExamsScreen';

type TabParamList = {
  Home: undefined;
  Students: undefined;
  Timetable: undefined;
  Fees: undefined;
  Exams: undefined;
  Settings: undefined;
};

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const Tab = createBottomTabNavigator<TabParamList>();

const ICONS: Record<keyof TabParamList, { on: IconName; off: IconName }> = {
  Home: { on: 'home', off: 'home-outline' },
  Students: { on: 'people', off: 'people-outline' },
  Timetable: { on: 'calendar', off: 'calendar-outline' },
  Fees: { on: 'wallet', off: 'wallet-outline' },
  Exams: { on: 'school', off: 'school-outline' },
  Settings: { on: 'settings', off: 'settings-outline' },
};

const navTheme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, background: colors.bg, card: '#FFFFFF', primary: colors.primary, text: colors.text, border: colors.border },
};

export default function App() {
  const [ready, setReady] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    initDatabase()
      .then(() => {
        if (active) setReady(true);
      })
      .catch((e: unknown) => {
        if (active) setError(e instanceof Error ? e.message : 'Database failed to start.');
      });
    return () => {
      active = false;
    };
  }, []);

  if (error) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: colors.bg }}>
        <Ionicons name="alert-circle" size={44} color={colors.red} />
        <Text style={{ marginTop: 10, color: colors.text, fontWeight: '700', fontSize: 16 }}>Could not open the database</Text>
        <Text style={{ marginTop: 6, color: colors.muted, textAlign: 'center' }}>{error}</Text>
      </View>
    );
  }

  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <NavigationContainer theme={navTheme}>
        <Tab.Navigator
          screenOptions={({ route }) => ({
            headerShown: false,
            tabBarActiveTintColor: colors.primary,
            tabBarInactiveTintColor: colors.muted,
            tabBarLabelStyle: { fontSize: 11.5, fontWeight: '700' },
            tabBarStyle: { backgroundColor: '#FFFFFF', borderTopColor: colors.border },
            tabBarIcon: ({ focused, color, size }) => (
              <Ionicons name={focused ? ICONS[route.name].on : ICONS[route.name].off} size={size} color={color} />
            ),
          })}
        >
          <Tab.Screen name="Home" component={HomeScreen} />
          <Tab.Screen name="Students" component={StudentsScreen} />
          <Tab.Screen name="Timetable" component={TimetableScreen} />
          <Tab.Screen name="Fees" component={FeesScreen} />
          <Tab.Screen name="Exams" component={ExamsScreen} />
          <Tab.Screen name="Settings" component={SettingsScreen} />
        </Tab.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}
