import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { 
  onAuthStateChanged, 
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  signOut as firebaseSignOut 
} from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '../firebase';

const AuthContext = createContext();

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null);
  const [userType, setUserType] = useState(null);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isCreator, setIsCreator] = useState(false);
  const [isClient, setIsClient] = useState(false);
  const [clientProfile, setClientProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  // Helper function to determine if a user has admin, superadmin, or creator rights
  const verifyRoles = async (user) => {
    if (!user) return { isSuper: false, isAdmin: false, isCreator: false, canAccessStudio: false, type: null };

    // 1. Primary email check for system owner (always full superadmin)
    const email = user.email?.toLowerCase();
    if (email === 'brandonrobinson81@gmail.com') {
      return { isSuper: true, isAdmin: true, isCreator: true, canAccessStudio: true, type: 'superadmin' };
    }

    try {
      // 2. Check Custom Claims in JWT Token
      const tokenResult = await user.getIdTokenResult(true);
      const claims = tokenResult?.claims || {};
      const roleClaim = (claims.role || claims.userType || '').toLowerCase();
      const isClaimSuper = roleClaim === 'superadmin' || roleClaim === 'superuser' || claims.superadmin === true || claims.superuser === true || claims.isSuperAdmin === true || claims.isSuperUser === true;
      const isClaimAdmin = isClaimSuper || roleClaim === 'admin' || claims.admin === true || claims.isAdmin === true;
      const isClaimCreator = isClaimAdmin || roleClaim === 'creator' || roleClaim === 'creater' || claims.creator === true || claims.isCreator === true;

      if (isClaimSuper) {
        return { isSuper: true, isAdmin: true, isCreator: true, canAccessStudio: true, canAccessARTest: true, type: 'superadmin' };
      }
      if (isClaimAdmin) {
        return { isSuper: false, isAdmin: true, isCreator: true, canAccessStudio: true, canAccessARTest: true, type: 'admin' };
      }
      if (isClaimCreator) {
        return { isSuper: false, isAdmin: false, isCreator: true, canAccessStudio: false, canAccessARTest: false, type: 'creator' };
      }

      // 3. Check Firestore 'users' collection (by UID)
      const userDocRef = doc(db, 'users', user.uid);
      const userSnap = await getDoc(userDocRef);
      if (userSnap.exists()) {
        const data = userSnap.data();
        const docRole = (data.role || data.userType || '').toLowerCase();
        const isDocSuper = docRole === 'superadmin' || docRole === 'superuser' || data.isSuperAdmin === true || data.isSuperUser === true;
        const isDocAdmin = isDocSuper || docRole === 'admin' || data.isAdmin === true;
        const isDocCreator = isDocAdmin || docRole === 'creator' || docRole === 'creater' || data.isCreator === true || data.creator === true;

        if (isDocSuper) {
          return { isSuper: true, isAdmin: true, isCreator: true, canAccessStudio: true, canAccessARTest: true, type: data.userType || 'superadmin' };
        }
        if (isDocAdmin) {
          return { isSuper: false, isAdmin: true, isCreator: true, canAccessStudio: true, canAccessARTest: true, type: data.userType || 'admin' };
        }
        if (isDocCreator) {
          return { isSuper: false, isAdmin: false, isCreator: true, canAccessStudio: false, canAccessARTest: false, type: data.userType || 'creator' };
        }
      }

      // 4. Check Firestore 'users' collection (by email)
      if (email) {
        const emailDocRef = doc(db, 'users', email);
        const emailSnap = await getDoc(emailDocRef);
        if (emailSnap.exists()) {
          const data = emailSnap.data();
          const docRole = (data.role || data.userType || '').toLowerCase();
          const isDocSuper = docRole === 'superadmin' || docRole === 'superuser' || data.isSuperAdmin === true || data.isSuperUser === true;
          const isDocAdmin = isDocSuper || docRole === 'admin' || data.isAdmin === true;
          const isDocCreator = isDocAdmin || docRole === 'creator' || docRole === 'creater' || data.isCreator === true || data.creator === true;

          if (isDocSuper) {
            return { isSuper: true, isAdmin: true, isCreator: true, canAccessStudio: true, canAccessARTest: true, type: data.userType || 'superadmin' };
          }
          if (isDocAdmin) {
            return { isSuper: false, isAdmin: true, isCreator: true, canAccessStudio: true, canAccessARTest: true, type: data.userType || 'admin' };
          }
          if (isDocCreator) {
            return { isSuper: false, isAdmin: false, isCreator: true, canAccessStudio: false, canAccessARTest: false, type: data.userType || 'creator' };
          }
        }
      }
      // 5. Check Firestore 'client_accounts' collection (Partner / Client Portal)
      const clientDocRef = doc(db, 'client_accounts', user.uid);
      const clientSnap = await getDoc(clientDocRef);
      if (clientSnap.exists()) {
        const cData = clientSnap.data();
        const profile = { uid: user.uid, ...cData };
        return {
          isSuper: false,
          isAdmin: false,
          isCreator: false,
          isClient: true,
          clientProfile: profile,
          canAccessStudio: Boolean(cData?.features?.studioAccess === true),
          canAccessARTest: false,
          type: 'client'
        };
      }
    } catch (err) {
      console.error('Error verifying admin permissions:', err);
    }

    return { isSuper: false, isAdmin: false, isCreator: false, isClient: false, clientProfile: null, canAccessStudio: false, canAccessARTest: false, type: 'user' };
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        setCurrentUser(user);
        const { isSuper, isAdmin: isAdm, isCreator: isCrt, isClient: isCli, clientProfile: cProf, type } = await verifyRoles(user);
        setIsSuperAdmin(isSuper);
        setIsAdmin(isAdm);
        setIsCreator(isCrt);
        setIsClient(Boolean(isCli));
        setClientProfile(cProf || null);
        setUserType(type);
      } else {
        setCurrentUser(null);
        setIsSuperAdmin(false);
        setIsAdmin(false);
        setIsCreator(false);
        setIsClient(false);
        setClientProfile(null);
        setUserType(null);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const refreshClientProfile = useCallback(async (uidOverride = null) => {
    const targetUid = uidOverride || auth.currentUser?.uid;
    if (!targetUid) return null;
    try {
      const snap = await getDoc(doc(db, 'client_accounts', targetUid));
      if (snap.exists()) {
        const profile = { uid: targetUid, ...snap.data() };
        setClientProfile(profile);
        setIsClient((prev) => prev || (!isAdmin && !isSuperAdmin));
        return profile;
      }
    } catch (err) {
      console.warn('[AuthContext] refreshClientProfile error:', err);
    }
    return null;
  }, [isAdmin, isSuperAdmin]);

  const login = async (email, password) => {
    const userCredential = await signInWithEmailAndPassword(auth, email, password);
    const user = userCredential.user;
    setCurrentUser(user);
    const { isSuper, isAdmin: isAdm, isCreator: isCrt, isClient: isCli, clientProfile: cProf, canAccessStudio: canStudio, type } = await verifyRoles(user);
    setIsSuperAdmin(isSuper);
    setIsAdmin(isAdm);
    setIsCreator(isCrt);
    setIsClient(Boolean(isCli));
    setClientProfile(cProf || null);
    setUserType(type);
    return {
      user,
      isSuperAdmin: isSuper,
      isSuperUser: isSuper,
      isAdmin: isAdm,
      isCreator: isCrt,
      isClient: Boolean(isCli),
      clientProfile: cProf || null,
      canAccessStudio: canStudio,
      userType: type
    };
  };

  const registerClient = async ({
    email,
    password,
    displayName,
    companyName,
    businessType = 'graphic_design',
    website = ''
  }) => {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanName = String(displayName || '').trim();
    const cleanCompany = String(companyName || '').trim();
    let cleanWebsite = String(website || '').trim();
    if (cleanWebsite && !/^https?:\/\//i.test(cleanWebsite)) {
      cleanWebsite = `https://${cleanWebsite}`;
    }

    let user = auth.currentUser;
    if (!user || user.email?.toLowerCase() !== cleanEmail) {
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      user = cred.user;
    }

    if (cleanName && user.displayName !== cleanName) {
      try {
        await updateProfile(user, { displayName: cleanName });
      } catch (err) {
        console.warn('[AuthContext] updateProfile notice:', err);
      }
    }

    const accountDoc = {
      uid: user.uid,
      email: cleanEmail || user.email || '',
      displayName: cleanName || user.displayName || cleanCompany || 'Partner',
      companyName: cleanCompany || cleanName || 'Partner Studio',
      businessType: businessType || 'other',
      website: cleanWebsite,
      role: 'client',
      status: 'active',
      features: {
        studioAccess: false,
        customBranding: false
      },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    await setDoc(doc(db, 'client_accounts', user.uid), accountDoc, { merge: false });
    const profile = { ...accountDoc, createdAt: new Date(), updatedAt: new Date() };
    setCurrentUser(user);
    setIsSuperAdmin(false);
    setIsAdmin(false);
    setIsCreator(false);
    setIsClient(true);
    setClientProfile(profile);
    setUserType('client');
    return { user, clientProfile: profile };
  };

  const logout = async () => {
    await firebaseSignOut(auth);
    setCurrentUser(null);
    setIsSuperAdmin(false);
    setIsAdmin(false);
    setIsCreator(false);
    setIsClient(false);
    setClientProfile(null);
    setUserType(null);
  };

  // Only authenticated admin users (superadmin or admin) have access to Studio 4D4 and AR-Test
  // Forward-compatible studioAccess flag defaults to false for all client accounts
  const canAccessStudio = Boolean(
    currentUser && (isSuperAdmin || isAdmin || (isClient && clientProfile?.features?.studioAccess === true))
  );
  const canAccessARTest = Boolean(currentUser && (isSuperAdmin || isAdmin));

  const isSuperUser = Boolean(currentUser && isSuperAdmin);

  const value = {
    currentUser,
    userType,
    isAdmin,
    isSuperAdmin,
    isSuperUser,
    isCreator,
    isClient,
    clientProfile,
    canAccessStudio,
    canAccessARTest,
    loading,
    login,
    registerClient,
    refreshClientProfile,
    logout
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}
